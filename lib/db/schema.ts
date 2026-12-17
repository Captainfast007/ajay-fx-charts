import { bigint, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { index as sqliteIndex, integer as sqliteInteger, primaryKey as sqlitePrimaryKey, real, sqliteTable, text as sqliteText } from "drizzle-orm/sqlite-core";

/**
 * Drawings are stored per symbol and shared across timeframes.
 * Watchlists are named lists of those symbols. The same symbol may appear in
 * several lists. SQL for both dialects lives in drizzle/migrations. The runtime
 * also creates the tables on first store use, and seeds one "Watchlist" from
 * the instrument list only when no list exists yet, so a fresh Postgres
 * database does not need a separate migrate step.
 */
export const drawingsPg = pgTable(
  "drawings",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
    symbol: text("symbol").notNull(),
    kind: text("kind").notNull(),
    points: jsonb("points").notNull(),
    color: text("color").notNull(),
    lineWidth: integer("line_width").notNull(),
    fillOpacity: doublePrecision("fill_opacity").notNull(),
    label: text("label").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("drawings_symbol_idx").on(table.symbol)],
);

export const drawingsSqlite = sqliteTable(
  "drawings",
  {
    id: sqliteInteger("id").primaryKey({ autoIncrement: true }),
    symbol: sqliteText("symbol").notNull(),
    kind: sqliteText("kind").notNull(),
    points: sqliteText("points").notNull(),
    color: sqliteText("color").notNull(),
    lineWidth: sqliteInteger("line_width").notNull(),
    fillOpacity: real("fill_opacity").notNull(),
    label: sqliteText("label").notNull().default(""),
    createdAt: sqliteText("created_at").notNull(),
    updatedAt: sqliteText("updated_at").notNull(),
  },
  (table) => [sqliteIndex("drawings_symbol_idx").on(table.symbol)],
);

export const watchlistsPg = pgTable("watchlists", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const watchlistSymbolsPg = pgTable(
  "watchlist_symbols",
  {
    watchlistId: bigint("watchlist_id", { mode: "number" })
      .notNull()
      .references(() => watchlistsPg.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.watchlistId, table.symbol] }),
    index("watchlist_symbols_order_idx").on(table.watchlistId, table.position),
  ],
);

export const watchlistsSqlite = sqliteTable("watchlists", {
  id: sqliteInteger("id").primaryKey({ autoIncrement: true }),
  name: sqliteText("name").notNull(),
  position: sqliteInteger("position").notNull(),
  createdAt: sqliteText("created_at").notNull(),
});

export const watchlistSymbolsSqlite = sqliteTable(
  "watchlist_symbols",
  {
    watchlistId: sqliteInteger("watchlist_id")
      .notNull()
      .references(() => watchlistsSqlite.id, { onDelete: "cascade" }),
    symbol: sqliteText("symbol").notNull(),
    position: sqliteInteger("position").notNull(),
  },
  (table) => [
    sqlitePrimaryKey({ columns: [table.watchlistId, table.symbol] }),
    sqliteIndex("watchlist_symbols_order_idx").on(table.watchlistId, table.position),
  ],
);
