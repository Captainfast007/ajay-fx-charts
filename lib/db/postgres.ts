import pg from "pg";
import type { Alert, AlertEvent, Candle } from "@/lib/types";
import type { Drawing, DrawingInput, DrawingKind, DrawingPoint } from "@/lib/drawings/model";
import type { CustomIndicator, CustomIndicatorUpsert, CustomInputDef, CustomInputValues } from "@/lib/indicators/types";
import { DEFAULT_WATCHLIST_NAME, DEFAULT_WATCHLIST_SYMBOLS, MAX_WATCHLISTS, WATCHLIST_ADVISORY_LOCK, type Watchlist } from "@/lib/watchlists";
import type { AlertPatch, Coverage, NewAlert, PushDevice, PushDeviceInput, Store } from "@/lib/db/types";

const SCHEMA = `
create table if not exists alerts (
  id bigint generated always as identity primary key,
  symbol text not null,
  price numeric(18, 8) not null check (price > 0),
  direction text not null check (direction in ('up', 'down', 'either')),
  repeat_mode text not null check (repeat_mode in ('once', 'every')),
  enabled boolean not null default true,
  last_price numeric(18, 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists alerts_enabled_symbol_idx on alerts (symbol) where enabled;

create table if not exists alert_events (
  id bigint generated always as identity primary key,
  alert_id bigint references alerts (id) on delete set null,
  symbol text not null,
  direction text not null check (direction in ('up', 'down')),
  level numeric(18, 8) not null,
  price numeric(18, 8) not null,
  previous_price numeric(18, 8) not null,
  fired_at timestamptz not null default now(),
  webhook_status text
);
create index if not exists alert_events_fired_at_idx on alert_events (fired_at);
create index if not exists alert_events_alert_id_idx on alert_events (alert_id);

create table if not exists settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists base_candles (
  provider text not null,
  symbol text not null,
  interval_sec integer not null,
  open_time bigint not null,
  open numeric(18, 8) not null,
  high numeric(18, 8) not null,
  low numeric(18, 8) not null,
  close numeric(18, 8) not null,
  volume numeric(20, 4),
  primary key (provider, symbol, interval_sec, open_time)
);

create table if not exists history_coverage (
  provider text not null,
  symbol text not null,
  interval_sec integer not null,
  earliest bigint,
  fetched_before bigint,
  ended boolean not null default false,
  tip_fetched_at bigint not null default 0,
  primary key (provider, symbol, interval_sec)
);

create table if not exists drawings (
  id bigint generated always as identity primary key,
  symbol text not null,
  kind text not null check (kind in ('hline', 'trend', 'ray', 'rect', 'fib', 'text')),
  points jsonb not null,
  color text not null,
  line_width integer not null check (line_width between 1 and 6),
  fill_opacity double precision not null check (fill_opacity >= 0 and fill_opacity <= 1),
  label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists drawings_symbol_idx on drawings (symbol);

create table if not exists push_subscriptions (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists watchlists (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 40),
  position integer not null,
  created_at timestamptz not null default now()
);

create table if not exists watchlist_symbols (
  watchlist_id bigint not null references watchlists (id) on delete cascade,
  symbol text not null,
  position integer not null,
  primary key (watchlist_id, symbol)
);
create index if not exists watchlist_symbols_order_idx on watchlist_symbols (watchlist_id, position);

create table if not exists custom_indicators (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 60),
  overlay boolean not null default true,
  pine_source text,
  code text not null,
  inputs jsonb not null default '[]'::jsonb,
  input_values jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
`;

export function createPostgresStore(connectionString: string): Store {
  const pool = new pg.Pool({
    connectionString,
    max: 1,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: sslOption(connectionString),
  });
  let ready: Promise<void> | null = null;
  const init = () => {
    ready ??= pool
      .query(SCHEMA)
      .then(() => pool.query("alter table history_coverage add column if not exists fetched_before bigint"))
      .then(() => seedDefaultWatchlist())
      .then(() => undefined);
    return ready;
  };

  async function seedDefaultWatchlist() {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock($1)", [WATCHLIST_ADVISORY_LOCK]);
      const { rows } = await client.query(`select count(*)::int as n from watchlists`);
      if (Number(rows[0].n) === 0) {
        const created = await client.query(
          `insert into watchlists (name, position)
           select $1, 0
           where not exists (select 1 from watchlists)
           returning id`,
          [DEFAULT_WATCHLIST_NAME],
        );
        const id = created.rows[0]?.id;
        if (id != null) {
          for (let index = 0; index < DEFAULT_WATCHLIST_SYMBOLS.length; index += 1) {
            await client.query(
              `insert into watchlist_symbols (watchlist_id, symbol, position) values ($1, $2, $3)`,
              [id, DEFAULT_WATCHLIST_SYMBOLS[index], index],
            );
          }
        }
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  async function readWatchlists(client: pg.Pool | pg.PoolClient = pool): Promise<Watchlist[]> {
    const lists = await client.query(`select id, name from watchlists order by position asc, id asc`);
    const symbols = await client.query(
      `select watchlist_id, symbol from watchlist_symbols order by position asc, symbol asc`,
    );
    const grouped = new Map<number, string[]>();
    for (const row of symbols.rows) {
      const id = Number(row.watchlist_id);
      const list = grouped.get(id) ?? [];
      list.push(String(row.symbol));
      grouped.set(id, list);
    }
    return lists.rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      symbols: grouped.get(Number(row.id)) ?? [],
    }));
  }

  async function withWatchlistLock<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock($1)", [WATCHLIST_ADVISORY_LOCK]);
      const result = await fn(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    async listAlerts() {
      await init();
      const { rows } = await pool.query(`select ${ALERT_COLS} from alerts order by id asc`);
      return rows.map(mapAlert);
    },
    async listEnabledAlerts() {
      await init();
      const { rows } = await pool.query(`select ${ALERT_COLS} from alerts where enabled order by id asc`);
      return rows.map(mapAlert);
    },
    async createAlert(input: NewAlert) {
      await init();
      const { rows } = await pool.query(
        `insert into alerts (symbol, price, direction, repeat_mode)
         values ($1, $2, $3, $4)
         returning ${ALERT_COLS}`,
        [input.symbol, input.price, input.direction, input.repeatMode],
      );
      return mapAlert(rows[0]);
    },
    async updateAlert(id, patch: AlertPatch) {
      await init();
      const { rows } = await pool.query(
        `update alerts set
           price = coalesce($2, price),
           direction = coalesce($3, direction),
           repeat_mode = coalesce($4, repeat_mode),
           enabled = coalesce($5, enabled),
           updated_at = now()
         where id = $1
         returning ${ALERT_COLS}`,
        [id, patch.price ?? null, patch.direction ?? null, patch.repeatMode ?? null, patch.enabled ?? null],
      );
      return rows[0] ? mapAlert(rows[0]) : null;
    },
    async deleteAlert(id) {
      await init();
      const result = await pool.query(`delete from alerts where id = $1`, [id]);
      return (result.rowCount ?? 0) > 0;
    },
    async listEvents(since, limit) {
      await init();
      const { rows } = await pool.query(
        `select ${EVENT_COLS} from alert_events
         where ($1::timestamptz is null or fired_at >= $1::timestamptz)
         order by fired_at asc, id asc
         limit $2`,
        [since, limit],
      );
      return rows.map(mapEvent);
    },
    async commitTick(id, price, classify) {
      await init();
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query("set local lock_timeout = '3s'");
        await client.query("set local statement_timeout = '8s'");
        const { rows } = await client.query(`select ${ALERT_COLS} from alerts where id = $1 for update`, [id]);
        const row = rows[0];
        if (!row || row.enabled !== true) {
          await client.query("commit");
          return null;
        }
        const alert = mapAlert(row);
        const cross = alert.lastPrice == null ? null : classify(alert.lastPrice, price, alert.price, alert.direction);
        const enabled = cross && alert.repeatMode === "once" ? false : true;
        const updated = await client.query(
          `update alerts set last_price = $2, enabled = $3, updated_at = now()
           where id = $1 and enabled and last_price is not distinct from $4`,
          [id, price, enabled, alert.lastPrice],
        );
        if ((updated.rowCount ?? 0) !== 1) {
          await client.query("commit");
          return null;
        }
        if (!cross || alert.lastPrice == null) {
          await client.query("commit");
          return null;
        }
        const inserted = await client.query(
          `insert into alert_events (alert_id, symbol, direction, level, price, previous_price)
           values ($1, $2, $3, $4, $5, $6)
           returning ${EVENT_COLS}`,
          [id, alert.symbol, cross, alert.price, price, alert.lastPrice],
        );
        await client.query("commit");
        return mapEvent(inserted.rows[0]);
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
    async setEventWebhook(id, status) {
      await init();
      await pool.query(`update alert_events set webhook_status = $2 where id = $1`, [id, status]);
    },
    async getSetting(key) {
      await init();
      const { rows } = await pool.query(`select value from settings where key = $1`, [key]);
      return rows[0]?.value ?? null;
    },
    async setSetting(key, value) {
      await init();
      await pool.query(
        `insert into settings (key, value) values ($1, $2)
         on conflict (key) do update set value = excluded.value, updated_at = now()`,
        [key, value],
      );
    },
    async readCandles(provider, symbol, intervalSec, start, end) {
      await init();
      const { rows } = await pool.query(
        `select open_time, open::float8 as open, high::float8 as high, low::float8 as low,
                close::float8 as close, volume::float8 as volume
         from base_candles
         where provider = $1 and symbol = $2 and interval_sec = $3 and open_time >= $4 and open_time < $5
         order by open_time asc`,
        [provider, symbol, intervalSec, start, end],
      );
      return rows.map((row) => ({
        time: Number(row.open_time),
        open: Number(row.open),
        high: Number(row.high),
        low: Number(row.low),
        close: Number(row.close),
        volume: row.volume == null ? null : Number(row.volume),
      }));
    },
    async upsertCandles(provider, symbol, intervalSec, candles: Candle[]) {
      await init();
      if (candles.length === 0) return;
      const client = await pool.connect();
      try {
        await client.query("begin");
        for (let i = 0; i < candles.length; i += 200) {
          const chunk = candles.slice(i, i + 200);
          const values: unknown[] = [];
          const tuples = chunk.map((candle, index) => {
            const base = index * 9;
            values.push(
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
            return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9})`;
          });
          await client.query(
            `insert into base_candles (provider, symbol, interval_sec, open_time, open, high, low, close, volume)
             values ${tuples.join(",")}
             on conflict (provider, symbol, interval_sec, open_time) do update set
               open = excluded.open, high = excluded.high, low = excluded.low,
               close = excluded.close, volume = excluded.volume`,
            values,
          );
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
    async getCoverage(provider, symbol, intervalSec) {
      await init();
      const { rows } = await pool.query(
        `select earliest, fetched_before, ended, tip_fetched_at from history_coverage
         where provider = $1 and symbol = $2 and interval_sec = $3`,
        [provider, symbol, intervalSec],
      );
      const row = rows[0];
      if (!row) return { earliest: null, fetchedBefore: null, ended: false, tipFetchedAt: 0 };
      return {
        earliest: row.earliest == null ? null : Number(row.earliest),
        fetchedBefore: row.fetched_before == null ? null : Number(row.fetched_before),
        ended: row.ended === true,
        tipFetchedAt: Number(row.tip_fetched_at),
      };
    },
    async saveCoverage(provider, symbol, intervalSec, coverage) {
      await init();
      await pool.query(
        `insert into history_coverage (provider, symbol, interval_sec, earliest, fetched_before, ended, tip_fetched_at)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (provider, symbol, interval_sec) do update set
           earliest = excluded.earliest, fetched_before = excluded.fetched_before,
           ended = excluded.ended, tip_fetched_at = excluded.tip_fetched_at`,
        [provider, symbol, intervalSec, coverage.earliest, coverage.fetchedBefore, coverage.ended, coverage.tipFetchedAt],
      );
    },
    async listPushDevices() {
      await init();
      const { rows } = await pool.query(
        `select id, endpoint, p256dh, auth, user_agent, created_at, last_seen_at
         from push_subscriptions order by id asc`,
      );
      return rows.map(mapPushPg);
    },
    async savePushDevice(input: PushDeviceInput) {
      await init();
      const { rows } = await pool.query(
        `insert into push_subscriptions (endpoint, p256dh, auth, user_agent)
         values ($1, $2, $3, $4)
         on conflict (endpoint) do update set
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           last_seen_at = now()
         returning id, endpoint, p256dh, auth, user_agent, created_at, last_seen_at`,
        [input.endpoint, input.p256dh, input.auth, input.userAgent],
      );
      return mapPushPg(rows[0]);
    },
    async deletePushDevice(id: number) {
      await init();
      const result = await pool.query(`delete from push_subscriptions where id = $1`, [id]);
      return (result.rowCount ?? 0) > 0;
    },
    async deletePushDeviceByEndpoint(endpoint: string) {
      await init();
      await pool.query(`delete from push_subscriptions where endpoint = $1`, [endpoint]);
    },
    async listDrawings(symbol: string) {
      await init();
      const { rows } = await pool.query(`select * from drawings where symbol = $1 order by id asc`, [symbol]);
      return rows.map(mapDrawingPg);
    },
    async createDrawing(input: DrawingInput) {
      await init();
      const { rows } = await pool.query(
        `insert into drawings (symbol, kind, points, color, line_width, fill_opacity, label)
         values ($1, $2, $3::jsonb, $4, $5, $6, $7)
         returning *`,
        [input.symbol, input.kind, JSON.stringify(input.points), input.color, input.lineWidth, input.fillOpacity, input.text],
      );
      return mapDrawingPg(rows[0]);
    },
    async updateDrawing(id: number, patch: Partial<Omit<DrawingInput, "symbol" | "kind">>) {
      await init();
      const { rows } = await pool.query(
        `update drawings set
           points = coalesce($2::jsonb, points),
           color = coalesce($3, color),
           line_width = coalesce($4, line_width),
           fill_opacity = coalesce($5, fill_opacity),
           label = coalesce($6, label),
           updated_at = now()
         where id = $1
         returning *`,
        [
          id,
          patch.points ? JSON.stringify(patch.points) : null,
          patch.color ?? null,
          patch.lineWidth ?? null,
          patch.fillOpacity ?? null,
          patch.text ?? null,
        ],
      );
      return rows[0] ? mapDrawingPg(rows[0]) : null;
    },
    async deleteDrawing(id: number) {
      await init();
      const result = await pool.query(`delete from drawings where id = $1`, [id]);
      return (result.rowCount ?? 0) > 0;
    },
    async deleteDrawingsForSymbol(symbol: string) {
      await init();
      const result = await pool.query(`delete from drawings where symbol = $1`, [symbol]);
      return result.rowCount ?? 0;
    },
    async listCustomIndicators() {
      await init();
      const { rows } = await pool.query(`select * from custom_indicators order by id asc`);
      return rows.map(mapCustomIndicatorPg);
    },
    async getCustomIndicator(id: number) {
      await init();
      const { rows } = await pool.query(`select * from custom_indicators where id = $1`, [id]);
      return rows[0] ? mapCustomIndicatorPg(rows[0]) : null;
    },
    async upsertCustomIndicator(input: CustomIndicatorUpsert) {
      await init();
      if (input.id === undefined) {
        const { rows } = await pool.query(
          `insert into custom_indicators (name, overlay, pine_source, code, inputs, input_values, enabled)
           values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
           returning *`,
          [
            input.name,
            input.overlay,
            input.pineSource ?? null,
            input.code,
            JSON.stringify(input.inputs),
            JSON.stringify(input.values ?? {}),
            input.enabled ?? true,
          ],
        );
        return mapCustomIndicatorPg(rows[0]);
      }
      const { rows } = await pool.query(
        `update custom_indicators set
           name = coalesce($2, name),
           overlay = coalesce($3, overlay),
           pine_source = case when $4::boolean then $5 else pine_source end,
           code = coalesce($6, code),
           inputs = coalesce($7::jsonb, inputs),
           input_values = coalesce($8::jsonb, input_values),
           enabled = coalesce($9, enabled),
           updated_at = now()
         where id = $1
         returning *`,
        [
          input.id,
          input.name ?? null,
          input.overlay ?? null,
          input.pineSource !== undefined,
          input.pineSource ?? null,
          input.code ?? null,
          input.inputs ? JSON.stringify(input.inputs) : null,
          input.values ? JSON.stringify(input.values) : null,
          input.enabled ?? null,
        ],
      );
      return rows[0] ? mapCustomIndicatorPg(rows[0]) : null;
    },
    async deleteCustomIndicator(id: number) {
      await init();
      const result = await pool.query(`delete from custom_indicators where id = $1`, [id]);
      return (result.rowCount ?? 0) > 0;
    },
    async listWatchlists() {
      await init();
      return readWatchlists();
    },
    async createWatchlist(name: string, symbols: string[]) {
      await init();
      return withWatchlistLock(async (client) => {
        const count = await client.query(`select count(*)::int as n from watchlists`);
        if (Number(count.rows[0].n) >= MAX_WATCHLISTS) return "full" as const;
        const max = await client.query(`select coalesce(max(position), -1)::int as n from watchlists`);
        const created = await client.query(`insert into watchlists (name, position) values ($1, $2) returning id`, [
          name,
          Number(max.rows[0].n) + 1,
        ]);
        const id = Number(created.rows[0].id);
        for (let index = 0; index < symbols.length; index += 1) {
          await client.query(`insert into watchlist_symbols (watchlist_id, symbol, position) values ($1, $2, $3)`, [
            id,
            symbols[index],
            index,
          ]);
        }
        const list = (await readWatchlists(client)).find((item) => item.id === id);
        if (!list) throw new Error("Watchlist insert failed.");
        return list;
      });
    },
    async renameWatchlist(id: number, name: string) {
      await init();
      return withWatchlistLock(async (client) => {
        const updated = await client.query(`update watchlists set name = $1 where id = $2`, [name, id]);
        if ((updated.rowCount ?? 0) === 0) return null;
        return (await readWatchlists(client)).find((item) => item.id === id) ?? null;
      });
    },
    async duplicateWatchlist(id: number, name: string) {
      await init();
      return withWatchlistLock(async (client) => {
        const count = await client.query(`select count(*)::int as n from watchlists`);
        if (Number(count.rows[0].n) >= MAX_WATCHLISTS) return "full" as const;
        const source = await client.query(`select id from watchlists where id = $1`, [id]);
        if ((source.rowCount ?? 0) === 0) return "missing" as const;
        const max = await client.query(`select coalesce(max(position), -1)::int as n from watchlists`);
        const created = await client.query(`insert into watchlists (name, position) values ($1, $2) returning id`, [
          name,
          Number(max.rows[0].n) + 1,
        ]);
        const copyId = Number(created.rows[0].id);
        await client.query(
          `insert into watchlist_symbols (watchlist_id, symbol, position)
           select $1, symbol, position from watchlist_symbols where watchlist_id = $2 order by position asc`,
          [copyId, id],
        );
        const list = (await readWatchlists(client)).find((item) => item.id === copyId);
        if (!list) throw new Error("Watchlist duplicate failed.");
        return list;
      });
    },
    async setWatchlistSymbols(id: number, symbols: string[]) {
      await init();
      return withWatchlistLock(async (client) => {
        const existing = await client.query(`select id from watchlists where id = $1`, [id]);
        if ((existing.rowCount ?? 0) === 0) return null;
        await client.query(`delete from watchlist_symbols where watchlist_id = $1`, [id]);
        for (let index = 0; index < symbols.length; index += 1) {
          await client.query(`insert into watchlist_symbols (watchlist_id, symbol, position) values ($1, $2, $3)`, [
            id,
            symbols[index],
            index,
          ]);
        }
        return (await readWatchlists(client)).find((item) => item.id === id) ?? null;
      });
    },
    async deleteWatchlist(id: number) {
      await init();
      return withWatchlistLock(async (client) => {
        const count = await client.query(`select count(*)::int as n from watchlists`);
        if (Number(count.rows[0].n) <= 1) return "last" as const;
        const deleted = await client.query(`delete from watchlists where id = $1`, [id]);
        return (deleted.rowCount ?? 0) > 0 ? "ok" as const : "missing" as const;
      });
    },
  };
}

function mapDrawingPg(row: {
  id: number;
  symbol: string;
  kind: string;
  points: DrawingPoint[] | string;
  color: string;
  line_width: number;
  fill_opacity: number;
  label: string;
}): Drawing {
  const points = typeof row.points === "string" ? (JSON.parse(row.points) as DrawingPoint[]) : row.points;
  return {
    id: Number(row.id),
    symbol: row.symbol,
    kind: row.kind as DrawingKind,
    points,
    color: row.color,
    lineWidth: row.line_width,
    fillOpacity: Number(row.fill_opacity),
    text: row.label ?? "",
  };
}

function jsonValue<T>(value: T | string): T {
  return typeof value === "string" ? (JSON.parse(value) as T) : value;
}

function mapCustomIndicatorPg(row: {
  id: number | string;
  name: string;
  overlay: boolean;
  pine_source: string | null;
  code: string;
  inputs: CustomInputDef[] | string;
  input_values: CustomInputValues | string;
  enabled: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}): CustomIndicator {
  return {
    id: Number(row.id),
    name: row.name,
    overlay: row.overlay,
    pineSource: row.pine_source,
    code: row.code,
    inputs: jsonValue(row.inputs),
    values: jsonValue(row.input_values),
    enabled: row.enabled,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapPushPg(row: {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: Date;
  last_seen_at: Date;
}): PushDevice {
  return {
    id: Number(row.id),
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent,
    createdAt: new Date(row.created_at).toISOString(),
    lastSeenAt: new Date(row.last_seen_at).toISOString(),
  };
}

const ALERT_COLS = `id, symbol, price::float8 as price, direction, repeat_mode, enabled, last_price::float8 as last_price, created_at, updated_at`;
const EVENT_COLS = `id, alert_id, symbol, direction, level::float8 as level, price::float8 as price, previous_price::float8 as previous_price, fired_at, webhook_status`;

function mapAlert(row: {
  id: number;
  symbol: string;
  price: number;
  direction: Alert["direction"];
  repeat_mode: Alert["repeatMode"];
  enabled: boolean;
  last_price: number | null;
  created_at: Date;
  updated_at: Date;
}): Alert {
  return {
    id: Number(row.id),
    symbol: row.symbol,
    price: Number(row.price),
    direction: row.direction,
    repeatMode: row.repeat_mode,
    enabled: row.enabled === true,
    lastPrice: row.last_price == null ? null : Number(row.last_price),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapEvent(row: {
  id: number;
  alert_id: number | null;
  symbol: string;
  direction: "up" | "down";
  level: number;
  price: number;
  previous_price: number;
  fired_at: Date;
  webhook_status: string | null;
}): AlertEvent {
  return {
    id: Number(row.id),
    alertId: row.alert_id == null ? null : Number(row.alert_id),
    symbol: row.symbol,
    direction: row.direction,
    level: Number(row.level),
    price: Number(row.price),
    previousPrice: Number(row.previous_price),
    firedAt: new Date(row.fired_at).toISOString(),
    webhookStatus: row.webhook_status,
  };
}

function sslOption(connectionString: string): pg.ConnectionConfig["ssl"] {
  if (/localhost|127\.0\.0\.1|sslmode=disable/.test(connectionString)) return undefined;
  if (/sslmode=/.test(connectionString)) return undefined;
  return { rejectUnauthorized: false };
}

