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
