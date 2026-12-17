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
