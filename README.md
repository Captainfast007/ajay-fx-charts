# Ajay FX

Personal forex desk for one trader in India. Candlesticks are in IST, alerts are stored and evaluated on the server, and the data source sits behind one interface so an NSE provider can be added later without touching the chart.

## What it does

- All 21 pairs from GBP, EUR, CHF, AUD, USD, NZD, and JPY, plus US indices, precious metals, and crypto, with last price and daily percent change.
- Candlesticks via [TradingView Lightweight Charts](https://tradingview.github.io/lightweight-charts/). Volume is drawn when the source actually has it (spot FX from these feeds usually does not).
- Timeframes: `1m`, `5m`, `15m`, `1h`, `4h`, `1D`, plus anything you type: `3m`, `7m`, `45m`, `2h`, `3h`, `6h`, `2D`, `1W`. Favourites and the last chart are saved on the server.
- Crosshair OHLC, zoom, scroll, dark theme, times in `Asia/Kolkata`.
- SMA, EMA (editable length), RSI, Jeremy Seydler Supply & Demand Zones (V8 engine, Daily/4H rules), and Hurst Trend Filter.
- Horizontal alert lines. Type a level or click the chart, then drag the line to change it. Crossing up, down, or either. Fire once, or every time the price crosses again.
- Alerts are evaluated on the server from the latest price, not from the chart timeframe. A fired alert is stored, shown in History, and can raise a browser notification.
- `GET /api/alerts/fired?since=ISO` for another system to forward alerts to chat.
- Optional webhook URL. Each fire is POSTed as JSON.
- Optional phone Web Push (installable PWA). Several devices can subscribe. Tapping a notification opens that pair.

## Run locally

```bash
cp .env.example .env.local
# set APP_PASSWORD, APP_SECRET, and CRON_SECRET
npm install
npm test
npm run dev
```

Open http://127.0.0.1:3000 and sign in. With no `DATABASE_URL`, alerts and candle cache live in `data/ajay-fx.db` (SQLite). That file is gitignored.

`APP_SECRET` signs the session cookie. Generate one with `openssl rand -hex 32`. The same `APP_PASSWORD` is accepted as `Authorization: Bearer <APP_PASSWORD>` on the API, which is how a chat bridge should call `/api/alerts/fired`.

## Data source

The default provider for forex is **Yahoo Finance** chart data (`EURUSD=X` and the other pairs). It needs no key and no paid plan. It is an unofficial endpoint, so it can change or rate-limit without notice. If that happens, set a free Twelve Data key and forex switches over. Indices, metals, and crypto stay on Yahoo either way. No new environment variable is required.

| | Yahoo Finance (default) | Twelve Data Basic (free) |
| --- | --- | --- |
| Key | None | `TWELVE_DATA_API_KEY` from [twelvedata.com/register](https://twelvedata.com/register) |
| Cost | Free, unofficial | Free Basic plan. Not licensed for commercial display. |
| Intraday | 1m, 2m, 5m, 15m, 30m, 1h, 90m, 4h | 1min, 5min, 15min, 30min, 45min, 1h, 2h, 4h, 8h |
| Delay | A few seconds to a minute. Not a tick feed. | Basic plan includes forex market data. Still not a tick feed. |
| History | About 7 days of 1-minute bars. About 2 years of 1-hour bars (Yahoo returns HTTP 422 past that). 4h is similar. | `outputsize` max **5000** bars per request. The app pages backward. Free plan is **8 credits/minute** and **800 credits/day**. One candle request is 1 credit. |
| Volume | Returned as 0. Treated as “no volume”, so the histogram stays hidden. | Same for spot FX: volume is usually empty. |
| Daily bars | Vendor daily bars are midnight UTC. This app does **not** use them. | Vendor daily bars are UTC. This app does **not** use them. |

`DATA_PROVIDER=yahoo|twelvedata|auto`. `auto` uses Twelve Data for forex when the key is set, otherwise Yahoo. With no key and Yahoo down, the chart shows the error instead of crashing. There is no paid-only source.

### Indices, metals, and crypto

Yahoo has no `XAUUSD=X` spot series, and its cash index symbols (`^NDX`, `^GSPC`, `^DJI`, `^RUT`) only print during the US cash session. Twelve Data Basic includes forex and crypto, but commodity **market data** starts on the Grow plan, and its index catalog does not list Nasdaq 100, S&P 500, Dow Jones, or Russell 2000. These instruments are therefore always read from Yahoo, including when forex uses Twelve Data, so a free key is not spent on them and a missing commodities plan cannot blank the chart.

The tickers below were checked for a live quote plus 1-minute and 1-hour OHLC. Index and metal prices are the **front-month future**, which is what US100 / US500 / US30 style CFDs track outside the cash session. Around expiry, Yahoo rolls `NQ=F` and the others to the next contract, and the chart can gap. Decimal places follow the contract: indices, gold, platinum, and crypto use 2; silver uses 3; forex is unchanged (3 for JPY, 5 otherwise).

| Symbol | Name | Yahoo ticker |
| --- | --- | --- |
| US100 | Nasdaq 100 | `NQ=F` |
| US500 | S&P 500 | `ES=F` |
| US30 | Dow Jones | `YM=F` |
| US2000 | Russell 2000 | `RTY=F` |
| XAUUSD | Gold | `GC=F` |
| XAGUSD | Silver | `SI=F` |
| XPTUSD | Platinum | `PL=F` |
| BTCUSD | Bitcoin | `BTC-USD` |
| ETHUSD | Ethereum | `ETH-USD` |

The symbol menu and the watchlist are grouped Forex, US Indices, Metals, Crypto. A fresh database seeds one Watchlist containing the 21 pairs plus these nine. A database that already has a watchlist is left as it is. The toolbar symbol menu still lists every instrument, and Add symbol can put them on an existing list. Alerts, drawings, and the candle cache use the same symbol strings. No schema change.

Twelve Data credit use is cached on purpose:

- A daily chart’s first open can take a few hourly requests (a 2-year window is more than 5000 hours). After that, closed bars are served from the database.
- The watchlist refreshes at most 8 symbols per minute when the key is in use, active pair first. Quotes may fill in over a few minutes.
- The alert checker only requests symbols that have an armed alert. Index, metal, and crypto quotes come from Yahoo and do not spend Twelve Data credits.

### Aggregation

If the provider has the interval, that series is used (Yahoo has native 4h; Twelve Data has native 45m and 2h). Otherwise the server builds it from the largest native bar that divides the target, so a base bar never straddles two buckets.

- Minutes and hours align to the **unix epoch in UTC**. `7m` buckets are 00:00, 00:07, 00:14, … UTC. `3h` buckets are 00:00, 03:00, 06:00, … UTC. `24h` is 24 UTC hours. It is not a forex day.
- **1D / 2D / …** are forex days. A day opens at **17:00 America/New_York** and closes the next 17:00 New York. Across US daylight-saving changes that is 23 or 25 hours, so days are counted on the New York calendar, not by dividing unix time by 86400. The candle timestamp is the open. In IST that is 03:30 during US standard time and 02:30 during US daylight time.
- **1W / 2W / …** open on **Sunday 17:00 America/New_York** (the FX week) and close the next Sunday 17:00. N-day and N-week buckets are aligned to a fixed epoch (1 Jan 1970 for days, Sunday 4 Jan 1970 for weeks), not to whatever range you scrolled to.
- Daily and weekly charts are always aggregated from 1-hour bars (or finer), including on Twelve Data, so the forex day stays consistent.
- OHLCV: open of the first base bar, high max, low min, close of the last, volume summed. Missing volume stays null. Empty buckets are not filled.

### History

- **1D** opens with about two years of forex days (as far as the provider’s hourly history goes; Yahoo is about two years).
- Other timeframes open a few hundred bars: about 8 hours of 1m, a few days of 5m/15m, a few weeks of 1h.
- Scrolling or zooming to the left edge calls `GET /api/candles?symbol=EURUSD&interval=1D&before=<unix>`. `end` is accepted as an alias of `before`. Both are an exclusive end timestamp (unix seconds or ISO).
- Closed bars are cached in the database. A second scroll over the same range does not call the provider. The forming bar is refreshed about every 30 seconds.
- Paging stops when the provider returns nothing further back.
- SMA, EMA, and RSI are recomputed on the full series after bars are prepended. EMA and RSI depend on the seed, so keeping the old values would be wrong.

## Alerts

Create one from the panel or by placing a level on the chart. Drag the line, or it stays put. Once-alerts disable themselves after they fire and can be armed again. Every-time alerts fire on each new cross: the price has to come back through the level and cross again. The first price the server sees only arms the alert; it does not fire.

Evaluation does not look at the chart timeframe. It compares the stored last price with the latest quote.

- `POST /api/alerts/evaluate` runs a check now (you must be signed in).
- `GET` or `POST /api/cron/evaluate` is the scheduled check. Both methods require `Authorization: Bearer $CRON_SECRET`. There is no Vercel Cron entry: Hobby only allows a cron once per day, and a more frequent expression fails the deployment.
- Calling it again with the same prices does not fire a second time. Overlapping calls lock the alert row (Postgres `FOR UPDATE`, SQLite immediate transaction), re-read `last_price`, and update it only if it is still the value just read. One cross produces one history row.
- Webhook body:

```json
{
  "id": 1,
  "alertId": 4,
  "symbol": "EURUSD",
  "direction": "up",
  "level": 1.08,
  "price": 1.0812,
  "previousPrice": 1.079,
  "firedAt": "2026-12-14T08:00:00.000Z"
}
```

Redirects are not followed. The call times out after 5 seconds. The history row records `ok`, `error`, or `skipped` when no webhook is set.

## Deploy

You need:

1. A [Vercel](https://vercel.com) project. The app does not use Vercel Cron. `vercel.json` only sets the function region to `bom1` (Mumbai), next to the database.
2. A hosted Postgres database. [Supabase](https://supabase.com) or [Neon](https://neon.tech) both have free tiers. Put the **server** connection string in `DATABASE_URL`. On Supabase use the session pooler or the direct URI from Project Settings → Database. Do not put the database URL or the anon key in the browser. This app is single-user: the Next.js server is the only database client, and the password gate is the access control. Row Level Security is not enabled because there is no per-user database role.
3. Environment variables (Production):

| Variable | Required | Purpose |
| --- | --- | --- |
| `APP_PASSWORD` | yes | Sign-in password and bearer token |
| `APP_SECRET` | yes | Session cookie HMAC (`openssl rand -hex 32`) |
| `CRON_SECRET` | yes | Bearer token the external scheduler sends to `/api/cron/evaluate` |
| `DATABASE_URL` | yes on Vercel | Postgres. Omit locally to use SQLite |
| `TWELVE_DATA_API_KEY` | no | Free key if you do not want to depend on Yahoo |
| `DATA_PROVIDER` | no | `auto` (default), `yahoo`, or `twelvedata` |
| `VAPID_PUBLIC_KEY` | no | Web Push public key. The browser is allowed to see this one |
| `VAPID_PRIVATE_KEY` | no | Web Push private key. Server only. Do not commit it |
| `VAPID_SUBJECT` | no | `mailto:` contact for the push service |

SQLite will not persist on Vercel. Without `DATABASE_URL` the deployed app cannot keep alerts.

The schema is created on startup (`bigint identity` keys, `timestamptz`, `numeric` prices, check constraints, and indexes on the alert symbol and `fired_at`). No separate migration step. The first request that opens the database runs `CREATE TABLE IF NOT EXISTS` from `lib/db/postgres.ts` (the same statements are in `drizzle/migrations/postgres`). That includes `watchlists` and `watchlist_symbols`. If `watchlists` is empty, the server inserts one list named Watchlist containing the forex pairs, US indices, metals, and crypto. A later deploy does not run that insert again, so renamed lists and edited symbols stay as they are. No new environment variable is required. Local SQLite does the same when `lib/db/sqlite.ts` opens the file.

Push the repo, import it in Vercel, set the variables, and deploy.

### External evaluator (every minute)

Trigger the check from Supabase with the `pg_cron` and `pg_net` extensions, once a minute. Point it at the deployment URL. `YOUR_CRON_SECRET` is the same value as `CRON_SECRET`. Prefer storing that secret in Supabase Vault and reading it in the command instead of leaving it in the schedule text.

```sql
select cron.schedule(
  'ajay-fx-evaluate',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://YOUR_DEPLOYMENT/api/cron/evaluate',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'),
    timeout_milliseconds := 8000
  ) as request_id;
  $$
);
```

`net.http_post` to the same URL works too. The handler only loads quotes for pairs that have an armed alert, then updates those rows. A second call that overlaps waits on the row lock (lock timeout 3 seconds, statement timeout 8 seconds) and does not insert another event.

### Phone notifications

The app is a PWA named Ajay FX (`display: standalone`). Alerts can also be Web Push messages when `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` are set. Generate them with `npx web-push generate-vapid-keys` and put them in the host environment, not in git. If they are missing, the button explains that and nothing else breaks.

Each signed-in browser can register. Subscriptions are stored in the database, so several phones can be listed and removed. **Send test notification** posts to all of them. When an alert fires, every subscription gets a message such as `EURUSD crossed above 1.08500`, with the price and IST time. Tapping it opens `/?symbol=EURUSD`. A push service response of 404 or 410 deletes that subscription.

- iPhone, iOS 16.4 or newer: Share → Add to Home Screen, open Ajay FX from the icon, then tap Enable phone notifications. A normal Safari tab cannot receive Web Push.
- Android Chrome: tap Enable phone notifications on the site. Installing is optional.

## Tests

```bash
npm test
```

Covers forex-day alignment across both 2026 daylight-saving transitions (23h and 25h), OHLCV aggregation (including 7m, 4h, 2D, and weekly buckets), interval parsing, indicator recomputation after prepending history, the once and every-time evaluator, and paged history with a provider cap of 5000 bars and a server-side cache.

## Layout

`lib/providers` is the only place that knows about Yahoo or Twelve Data. `MarketDataProvider` is the seam for a later NSE source. Charts, alerts, and the cache talk to that interface plus the aggregation in `lib/aggregate.ts`.
