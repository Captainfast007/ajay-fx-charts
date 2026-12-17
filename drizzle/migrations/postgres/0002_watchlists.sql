-- Named watchlists. Applied at runtime by lib/db/postgres.ts (CREATE TABLE IF NOT EXISTS
-- on first store use). This file matches that DDL. The default "Watchlist" row and
-- its symbols are inserted in TypeScript, and only when the table is empty.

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
