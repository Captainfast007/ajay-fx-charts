-- Named watchlists. Applied at runtime by lib/db/sqlite.ts (CREATE TABLE IF NOT EXISTS
-- when the store opens). This file matches that DDL. The default "Watchlist" row and
-- its symbols are inserted in TypeScript, and only when the table is empty.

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
