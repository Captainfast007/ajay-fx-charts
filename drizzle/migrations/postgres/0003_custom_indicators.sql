-- Mirrors the runtime SCHEMA in lib/db/postgres.ts (tables are created automatically on first use).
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
