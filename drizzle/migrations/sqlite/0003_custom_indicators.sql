-- Mirrors the runtime SCHEMA in lib/db/sqlite.ts (tables are created automatically on first use).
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
