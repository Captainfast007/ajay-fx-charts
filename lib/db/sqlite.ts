import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import type { Alert, AlertEvent, Candle, Direction } from "@/lib/types";
import type { Drawing, DrawingInput, DrawingKind, DrawingPoint } from "@/lib/drawings/model";
import type { CustomIndicator, CustomIndicatorUpsert, CustomInputDef, CustomInputValues } from "@/lib/indicators/types";
import { DEFAULT_WATCHLIST_NAME, DEFAULT_WATCHLIST_SYMBOLS, MAX_WATCHLISTS, type Watchlist } from "@/lib/watchlists";
import type { Coverage, NewAlert, PushDevice, PushDeviceInput, Store } from "@/lib/db/types";

const SCHEMA = `
create table if not exists alerts (
  id integer primary key autoincrement,
  symbol text not null,
  price real not null check (price > 0),
  direction text not null check (direction in ('up', 'down', 'either')),
  repeat_mode text not null check (repeat_mode in ('once', 'every')),
  enabled integer not null default 1 check (enabled in (0, 1)),
  last_price real,
  created_at text not null,
  updated_at text not null
);
create index if not exists alerts_enabled_symbol_idx on alerts (symbol) where enabled = 1;

create table if not exists alert_events (
  id integer primary key autoincrement,
  alert_id integer references alerts (id) on delete set null,
  symbol text not null,
  direction text not null check (direction in ('up', 'down')),
  level real not null,
  price real not null,
  previous_price real not null,
  fired_at text not null,
  webhook_status text
);
create index if not exists alert_events_fired_at_idx on alert_events (fired_at);
create index if not exists alert_events_alert_id_idx on alert_events (alert_id);

create table if not exists settings (
  key text primary key,
  value text not null,
  updated_at text not null
);

create table if not exists base_candles (
  provider text not null,
  symbol text not null,
  interval_sec integer not null,
  open_time integer not null,
  open real not null,
  high real not null,
  low real not null,
  close real not null,
  volume real,
  primary key (provider, symbol, interval_sec, open_time)
);

create table if not exists history_coverage (
  provider text not null,
  symbol text not null,
  interval_sec integer not null,
  earliest integer,
  fetched_before integer,
  ended integer not null default 0 check (ended in (0, 1)),
  tip_fetched_at integer not null default 0,
  primary key (provider, symbol, interval_sec)
);

create table if not exists drawings (
  id integer primary key autoincrement,
  symbol text not null,
  kind text not null check (kind in ('hline', 'trend', 'ray', 'rect', 'fib', 'text')),
  points text not null,
  color text not null,
  line_width integer not null check (line_width between 1 and 6),
  fill_opacity real not null check (fill_opacity >= 0 and fill_opacity <= 1),
  label text not null default '',
  created_at text not null,
  updated_at text not null
);
create index if not exists drawings_symbol_idx on drawings (symbol);

create table if not exists push_subscriptions (
  id integer primary key autoincrement,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at text not null,
  last_seen_at text not null
);

create table if not exists watchlists (
  id integer primary key autoincrement,
  name text not null check (length(name) between 1 and 40),
  position integer not null,
  created_at text not null
);

create table if not exists watchlist_symbols (
  watchlist_id integer not null references watchlists (id) on delete cascade,
  symbol text not null,
  position integer not null,
  primary key (watchlist_id, symbol)
);
create index if not exists watchlist_symbols_order_idx on watchlist_symbols (watchlist_id, position);

create table if not exists custom_indicators (
  id integer primary key autoincrement,
  name text not null check (length(name) between 1 and 60),
  overlay integer not null default 1,
  pine_source text,
  code text not null,
  inputs text not null default '[]',
  input_values text not null default '{}',
  enabled integer not null default 1,
  created_at text not null,
  updated_at text not null
);
`;

type AlertRow = {
  id: number;
  symbol: string;
  price: number;
  direction: Alert["direction"];
  repeat_mode: Alert["repeatMode"];
  enabled: number;
  last_price: number | null;
  created_at: string;
  updated_at: string;
};

type EventRow = {
  id: number;
  alert_id: number | null;
  symbol: string;
  direction: "up" | "down";
  level: number;
  price: number;
  previous_price: number;
  fired_at: string;
  webhook_status: string | null;
};

export function createSqliteStore(filename = ":memory:"): Store {
  if (filename !== ":memory:") {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  if (filename !== ":memory:") db.pragma("journal_mode = WAL");
  db.exec(SCHEMA);
  const columns = db.prepare("pragma table_info(history_coverage)").all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "fetched_before")) {
    db.exec("alter table history_coverage add column fetched_before integer");
  }
  seedWatchlists();

  function watchlistCount() {
    return (db.prepare(`select count(*) as n from watchlists`).get() as { n: number }).n;
  }

  function readWatchlists(): Watchlist[] {
    const lists = db.prepare(`select id, name from watchlists order by position asc, id asc`).all() as Array<{ id: number; name: string }>;
    const symbols = db.prepare(`select watchlist_id, symbol from watchlist_symbols order by position asc, symbol asc`).all() as Array<{
      watchlist_id: number;
      symbol: string;
    }>;
    const grouped = new Map<number, string[]>();
    for (const row of symbols) {
      const list = grouped.get(row.watchlist_id) ?? [];
      list.push(row.symbol);
      grouped.set(row.watchlist_id, list);
    }
    return lists.map((list) => ({ id: list.id, name: list.name, symbols: grouped.get(list.id) ?? [] }));
  }

  function seedWatchlists() {
    if (watchlistCount() > 0) return;
    const now = new Date().toISOString();
    const run = db.transaction(() => {
      if (watchlistCount() > 0) return;
      const info = db.prepare(`insert into watchlists (name, position, created_at) values (?, 0, ?)`).run(DEFAULT_WATCHLIST_NAME, now);
      const id = Number(info.lastInsertRowid);
      const insert = db.prepare(`insert into watchlist_symbols (watchlist_id, symbol, position) values (?, ?, ?)`);
      DEFAULT_WATCHLIST_SYMBOLS.forEach((symbol, index) => insert.run(id, symbol, index));
    });
    run.immediate();
  }

  function nextPosition() {
    return (db.prepare(`select coalesce(max(position), -1) as n from watchlists`).get() as { n: number }).n + 1;
  }

  const insertAlert = db.prepare(
    `insert into alerts (symbol, price, direction, repeat_mode, enabled, last_price, created_at, updated_at)
     values (@symbol, @price, @direction, @repeat_mode, 1, null, @now, @now)`,
  );
  const selectAlert = db.prepare(`select * from alerts where id = ?`);
  const listAlertsStmt = db.prepare(`select * from alerts order by id asc`);
  const listEnabledStmt = db.prepare(`select * from alerts where enabled = 1 order by id asc`);
  const deleteAlertStmt = db.prepare(`delete from alerts where id = ?`);
  const insertEvent = db.prepare(
    `insert into alert_events (alert_id, symbol, direction, level, price, previous_price, fired_at, webhook_status)
     values (@alert_id, @symbol, @direction, @level, @price, @previous_price, @fired_at, null)`,
  );
  const selectEvent = db.prepare(`select * from alert_events where id = ?`);
  const listEventsStmt = db.prepare(
    `select * from alert_events where (? is null or fired_at >= ?) order by fired_at asc, id asc limit ?`,
  );
  const webhookStmt = db.prepare(`update alert_events set webhook_status = ? where id = ?`);
  const getSettingStmt = db.prepare(`select value from settings where key = ?`);
  const setSettingStmt = db.prepare(
    `insert into settings (key, value, updated_at) values (?, ?, ?)
     on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at`,
  );
  const readCandlesStmt = db.prepare(
    `select open_time, open, high, low, close, volume from base_candles
     where provider = ? and symbol = ? and interval_sec = ? and open_time >= ? and open_time < ?
     order by open_time asc`,
  );
  const upsertCandle = db.prepare(
    `insert into base_candles (provider, symbol, interval_sec, open_time, open, high, low, close, volume)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict(provider, symbol, interval_sec, open_time) do update set
       open = excluded.open, high = excluded.high, low = excluded.low,
       close = excluded.close, volume = excluded.volume`,
  );
  const upsertMany = db.transaction((provider: string, symbol: string, intervalSec: number, candles: Candle[]) => {
    for (const candle of candles) {
      upsertCandle.run(
        provider,
        symbol,
        intervalSec,
        candle.time,
        candle.open,
        candle.high,
        candle.low,
        candle.close,
        candle.volume,
      );
    }
  });
  const getCoverageStmt = db.prepare(
    `select earliest, fetched_before, ended, tip_fetched_at from history_coverage where provider = ? and symbol = ? and interval_sec = ?`,
  );
  const saveCoverageStmt = db.prepare(
    `insert into history_coverage (provider, symbol, interval_sec, earliest, fetched_before, ended, tip_fetched_at)
     values (?, ?, ?, ?, ?, ?, ?)
     on conflict(provider, symbol, interval_sec) do update set
       earliest = excluded.earliest, fetched_before = excluded.fetched_before,
       ended = excluded.ended, tip_fetched_at = excluded.tip_fetched_at`,
  );

  const updateTick = db.prepare(
    `update alerts set last_price = ?, enabled = ?, updated_at = ?
     where id = ? and enabled = 1 and last_price is ?`,
  );
  const commit = db.transaction(
    (
      id: number,
      price: number,
      classify: (previous: number, current: number, level: number, direction: Direction) => "up" | "down" | null,
    ): AlertEvent | null => {
      const row = selectAlert.get(id) as AlertRow | undefined;
      if (!row || row.enabled !== 1) return null;
      const now = new Date().toISOString();
      let cross: "up" | "down" | null = null;
      if (row.last_price != null) cross = classify(row.last_price, price, row.price, row.direction);
      const enabled = cross && row.repeat_mode === "once" ? 0 : 1;
      // last_price IS ? matches the price we just read, including null. A concurrent
      // checker that already wrote the row updates zero rows, so it cannot insert a second event.
      const updated = updateTick.run(price, enabled, now, id, row.last_price);
      if (updated.changes !== 1) return null;
      if (!cross || row.last_price == null) return null;
      const info = insertEvent.run({
        alert_id: row.id,
        symbol: row.symbol,
        direction: cross,
        level: row.price,
        price,
        previous_price: row.last_price,
        fired_at: now,
      });
      return mapEvent(selectEvent.get(info.lastInsertRowid) as EventRow);
    },
  );

  return {
    async listAlerts() {
      return (listAlertsStmt.all() as AlertRow[]).map(mapAlert);
    },
    async listEnabledAlerts() {
      return (listEnabledStmt.all() as AlertRow[]).map(mapAlert);
    },
    async createAlert(input: NewAlert) {
      const now = new Date().toISOString();
      const info = insertAlert.run({ ...input, repeat_mode: input.repeatMode, now });
      return mapAlert(selectAlert.get(info.lastInsertRowid) as AlertRow);
    },
    async updateAlert(id, patch) {
      const current = selectAlert.get(id) as AlertRow | undefined;
      if (!current) return null;
      const next = {
        price: patch.price ?? current.price,
        direction: patch.direction ?? current.direction,
        repeat_mode: patch.repeatMode ?? current.repeat_mode,
        enabled: patch.enabled == null ? current.enabled : patch.enabled ? 1 : 0,
      };
      db.prepare(
        `update alerts set price = ?, direction = ?, repeat_mode = ?, enabled = ?, updated_at = ? where id = ?`,
      ).run(next.price, next.direction, next.repeat_mode, next.enabled, new Date().toISOString(), id);
      return mapAlert(selectAlert.get(id) as AlertRow);
    },
    async deleteAlert(id) {
      return deleteAlertStmt.run(id).changes > 0;
    },
    async listEvents(since, limit) {
      return (listEventsStmt.all(since, since, limit) as EventRow[]).map(mapEvent);
    },
    async commitTick(id, price, classify) {
      return commit.immediate(id, price, classify);
    },
    async setEventWebhook(id, status) {
      webhookStmt.run(status, id);
    },
    async getSetting(key) {
      const row = getSettingStmt.get(key) as { value: string } | undefined;
      return row?.value ?? null;
    },
    async setSetting(key, value) {
      setSettingStmt.run(key, value, new Date().toISOString());
    },
    async readCandles(provider, symbol, intervalSec, start, end) {
      const rows = readCandlesStmt.all(provider, symbol, intervalSec, start, end) as Array<{
        open_time: number;
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number | null;
      }>;
      return rows.map((row) => ({
        time: row.open_time,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        volume: row.volume,
      }));
    },
    async upsertCandles(provider, symbol, intervalSec, candles) {
      if (candles.length === 0) return;
      upsertMany(provider, symbol, intervalSec, candles);
    },
    async getCoverage(provider, symbol, intervalSec) {
      const row = getCoverageStmt.get(provider, symbol, intervalSec) as
        | { earliest: number | null; fetched_before: number | null; ended: number; tip_fetched_at: number }
        | undefined;
      if (!row) return { earliest: null, fetchedBefore: null, ended: false, tipFetchedAt: 0 };
      return {
        earliest: row.earliest,
        fetchedBefore: row.fetched_before,
        ended: row.ended === 1,
        tipFetchedAt: row.tip_fetched_at,
      };
    },
    async saveCoverage(provider, symbol, intervalSec, coverage: Coverage) {
      saveCoverageStmt.run(
        provider,
        symbol,
        intervalSec,
        coverage.earliest,
        coverage.fetchedBefore,
        coverage.ended ? 1 : 0,
        coverage.tipFetchedAt,
      );
    },
    async listPushDevices() {
      return (db.prepare(`select * from push_subscriptions order by id asc`).all() as PushRow[]).map(mapPush);
    },
    async savePushDevice(input: PushDeviceInput) {
      const now = new Date().toISOString();
      db.prepare(
        `insert into push_subscriptions (endpoint, p256dh, auth, user_agent, created_at, last_seen_at)
         values (?, ?, ?, ?, ?, ?)
         on conflict(endpoint) do update set
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           last_seen_at = excluded.last_seen_at`,
      ).run(input.endpoint, input.p256dh, input.auth, input.userAgent, now, now);
      return mapPush(db.prepare(`select * from push_subscriptions where endpoint = ?`).get(input.endpoint) as PushRow);
    },
    async deletePushDevice(id: number) {
      return db.prepare(`delete from push_subscriptions where id = ?`).run(id).changes > 0;
    },
    async deletePushDeviceByEndpoint(endpoint: string) {
      db.prepare(`delete from push_subscriptions where endpoint = ?`).run(endpoint);
    },
    async listDrawings(symbol: string) {
      return (db.prepare(`select * from drawings where symbol = ? order by id asc`).all(symbol) as DrawingRow[]).map(mapDrawing);
    },
    async createDrawing(input: DrawingInput) {
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `insert into drawings (symbol, kind, points, color, line_width, fill_opacity, label, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(input.symbol, input.kind, JSON.stringify(input.points), input.color, input.lineWidth, input.fillOpacity, input.text, now, now);
      return mapDrawing(db.prepare(`select * from drawings where id = ?`).get(info.lastInsertRowid) as DrawingRow);
    },
    async updateDrawing(id: number, patch: Partial<Omit<DrawingInput, "symbol" | "kind">>) {
      const current = db.prepare(`select * from drawings where id = ?`).get(id) as DrawingRow | undefined;
      if (!current) return null;
      const next = mapDrawing(current);
      db.prepare(
        `update drawings set points = ?, color = ?, line_width = ?, fill_opacity = ?, label = ?, updated_at = ? where id = ?`,
      ).run(
        JSON.stringify(patch.points ?? next.points),
        patch.color ?? next.color,
        patch.lineWidth ?? next.lineWidth,
        patch.fillOpacity ?? next.fillOpacity,
        patch.text ?? next.text,
        new Date().toISOString(),
        id,
      );
      return mapDrawing(db.prepare(`select * from drawings where id = ?`).get(id) as DrawingRow);
    },
    async deleteDrawing(id: number) {
      return db.prepare(`delete from drawings where id = ?`).run(id).changes > 0;
    },
    async deleteDrawingsForSymbol(symbol: string) {
      return db.prepare(`delete from drawings where symbol = ?`).run(symbol).changes;
    },
    async listCustomIndicators() {
      return (db.prepare(`select * from custom_indicators order by id asc`).all() as CustomIndicatorRow[]).map(mapCustomIndicator);
    },
    async getCustomIndicator(id: number) {
      const row = db.prepare(`select * from custom_indicators where id = ?`).get(id) as CustomIndicatorRow | undefined;
      return row ? mapCustomIndicator(row) : null;
    },
    async upsertCustomIndicator(input: CustomIndicatorUpsert) {
      const now = new Date().toISOString();
      if (input.id === undefined) {
        const info = db
          .prepare(
            `insert into custom_indicators (name, overlay, pine_source, code, inputs, input_values, enabled, created_at, updated_at)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            input.name,
            input.overlay ? 1 : 0,
            input.pineSource ?? null,
            input.code,
            JSON.stringify(input.inputs),
            JSON.stringify(input.values ?? {}),
            (input.enabled ?? true) ? 1 : 0,
            now,
            now,
          );
        return mapCustomIndicator(
          db.prepare(`select * from custom_indicators where id = ?`).get(info.lastInsertRowid) as CustomIndicatorRow,
        );
      }
      const current = db.prepare(`select * from custom_indicators where id = ?`).get(input.id) as CustomIndicatorRow | undefined;
      if (!current) return null;
      const next = mapCustomIndicator(current);
      db.prepare(
        `update custom_indicators set name = ?, overlay = ?, pine_source = ?, code = ?, inputs = ?, input_values = ?, enabled = ?, updated_at = ? where id = ?`,
      ).run(
        input.name ?? next.name,
        (input.overlay ?? next.overlay) ? 1 : 0,
        input.pineSource !== undefined ? input.pineSource : next.pineSource,
        input.code ?? next.code,
        JSON.stringify(input.inputs ?? next.inputs),
        JSON.stringify(input.values ?? next.values),
        (input.enabled ?? next.enabled) ? 1 : 0,
        now,
        input.id,
      );
      return mapCustomIndicator(db.prepare(`select * from custom_indicators where id = ?`).get(input.id) as CustomIndicatorRow);
    },
    async deleteCustomIndicator(id: number) {
      return db.prepare(`delete from custom_indicators where id = ?`).run(id).changes > 0;
    },
    async listWatchlists() {
      return readWatchlists();
    },
    async createWatchlist(name: string, symbols: string[]) {
      const run = db.transaction(() => {
        if (watchlistCount() >= MAX_WATCHLISTS) return "full" as const;
        const now = new Date().toISOString();
        const info = db.prepare(`insert into watchlists (name, position, created_at) values (?, ?, ?)`).run(name, nextPosition(), now);
        const id = Number(info.lastInsertRowid);
        const insert = db.prepare(`insert into watchlist_symbols (watchlist_id, symbol, position) values (?, ?, ?)`);
        symbols.forEach((symbol, index) => insert.run(id, symbol, index));
        return readWatchlists().find((list) => list.id === id) ?? null;
      });
      const created = run.immediate();
      if (created === "full") return created;
      if (!created) throw new Error("Watchlist insert failed.");
      return created;
    },
    async renameWatchlist(id: number, name: string) {
      const info = db.prepare(`update watchlists set name = ? where id = ?`).run(name, id);
      if (info.changes === 0) return null;
      return readWatchlists().find((list) => list.id === id) ?? null;
    },
    async duplicateWatchlist(id: number, name: string) {
      const run = db.transaction(() => {
        if (watchlistCount() >= MAX_WATCHLISTS) return "full" as const;
        const source = db.prepare(`select id from watchlists where id = ?`).get(id);
        if (!source) return "missing" as const;
        const now = new Date().toISOString();
        const info = db.prepare(`insert into watchlists (name, position, created_at) values (?, ?, ?)`).run(name, nextPosition(), now);
        const copyId = Number(info.lastInsertRowid);
        db.prepare(
          `insert into watchlist_symbols (watchlist_id, symbol, position)
           select ?, symbol, position from watchlist_symbols where watchlist_id = ? order by position asc`,
        ).run(copyId, id);
        return readWatchlists().find((list) => list.id === copyId) ?? null;
      });
      const created = run.immediate();
      if (created === "full" || created === "missing") return created;
      if (!created) throw new Error("Watchlist duplicate failed.");
      return created;
    },
    async setWatchlistSymbols(id: number, symbols: string[]) {
      const run = db.transaction(() => {
        const exists = db.prepare(`select id from watchlists where id = ?`).get(id);
        if (!exists) return false;
        db.prepare(`delete from watchlist_symbols where watchlist_id = ?`).run(id);
        const insert = db.prepare(`insert into watchlist_symbols (watchlist_id, symbol, position) values (?, ?, ?)`);
        symbols.forEach((symbol, index) => insert.run(id, symbol, index));
        return true;
      });
      if (!run.immediate()) return null;
      return readWatchlists().find((list) => list.id === id) ?? null;
    },
    async deleteWatchlist(id: number) {
      const run = db.transaction(() => {
        if (watchlistCount() <= 1) return "last" as const;
        const info = db.prepare(`delete from watchlists where id = ?`).run(id);
        return info.changes > 0 ? "ok" as const : "missing" as const;
      });
      return run.immediate();
    },
  };
}

type DrawingRow = {
  id: number;
  symbol: string;
  kind: string;
  points: string;
  color: string;
  line_width: number;
  fill_opacity: number;
  label: string;
  created_at: string;
  updated_at: string;
};

type CustomIndicatorRow = {
  id: number;
  name: string;
  overlay: number;
  pine_source: string | null;
  code: string;
  inputs: string;
  input_values: string;
  enabled: number;
  created_at: string;
  updated_at: string;
};

function mapCustomIndicator(row: CustomIndicatorRow): CustomIndicator {
  return {
    id: row.id,
    name: row.name,
    overlay: row.overlay === 1,
    pineSource: row.pine_source,
    code: row.code,
    inputs: JSON.parse(row.inputs) as CustomInputDef[],
    values: JSON.parse(row.input_values) as CustomInputValues,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDrawing(row: DrawingRow): Drawing {
  const points = JSON.parse(row.points) as DrawingPoint[];
  return {
    id: row.id,
    symbol: row.symbol,
    kind: row.kind as DrawingKind,
    points,
    color: row.color,
    lineWidth: row.line_width,
    fillOpacity: row.fill_opacity,
    text: row.label,
  };
}

type PushRow = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
};

function mapPush(row: PushRow): PushDevice {
  return {
    id: row.id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}

function mapAlert(row: AlertRow): Alert {
  return {
    id: row.id,
    symbol: row.symbol,
    price: row.price,
    direction: row.direction,
    repeatMode: row.repeat_mode,
    enabled: row.enabled === 1,
    lastPrice: row.last_price,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEvent(row: EventRow): AlertEvent {
  return {
    id: row.id,
    alertId: row.alert_id,
    symbol: row.symbol,
    direction: row.direction,
    level: row.level,
    price: row.price,
    previousPrice: row.previous_price,
    firedAt: row.fired_at,
    webhookStatus: row.webhook_status,
  };
}

void path;

