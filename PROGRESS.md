# PROGRESS: Desktop UI Redesign (TradingView-style full-bleed)

Spec: milestone files desktop-M1 … desktop-M4. Base: origin/main e735fec.

## Milestones
- [x] M1: Desktop shell, full-bleed black canvas, top-center floating pill navigation
- [x] M2: Top-left compact HUD overlay + right-axis live price polish
- [x] M3: Floating bottom controls + draggable desktop favourites drawing bar
- [ ] M4: Polish, overlay styling, keyboard shortcuts, responsive checks, full verification

## Files created / modified
- Created: `components/desktop/DesktopNav.tsx`
- Modified: `components/ChartApp.tsx`, `components/PriceChart.tsx` (palette lines only), `app/globals.css` (appended only), `PROGRESS.md`
- M3 created: `components/desktop/DesktopBottomBar.tsx`, `components/desktop/DesktopPopovers.tsx`. M3 modified: `components/ChartApp.tsx`, `components/PriceChart.tsx` (`gridVisible` prop + effect only), `components/drawings/DrawingToolbar.tsx` (grip span only), `app/globals.css` (desktop block).
- M2 created: `components/desktop/DesktopHud.tsx`. M2 modified: `components/ChartApp.tsx` (HUD import, `hudRows`, `<DesktopHud>` in `.chart-wrap` before `<ChartOverlay>`), `app/globals.css` (HUD rules inside the existing desktop block). `PriceChart.tsx` untouched in M2.
- `CLAUDE.md`: already contained the desktop redesign rules in the bundle; left unchanged (no duplicate append).

## Finalized contracts
### Desktop view state
- `export type DesktopView = "chart" | "watch" | "alerts" | "indicators" | "profile";` (exported from `components/desktop/DesktopNav.tsx`)
- `ChartApp.tsx`: `const [deskView, setDeskView] = useState<DesktopView>("chart")`, separate from mobile `tab`.
- Root `.desk` has `data-dview={deskView}` (values: `chart | watch | alerts | indicators | profile`).
- `Esc` (effect active only while `deskView !== "chart"`) returns to `"chart"`. Clicking the Chart tab or the overlay × does the same.
- `PriceChart` is never unmounted by view changes; overlays are siblings inside `.stage`.
### Desktop components
- `DesktopNav` props: `{ view: DesktopView; onView: (v: DesktopView) => void }`. Tabs in order: Watchlist | Chart | Alerts | Indicators | Profile. Root `.d-nav` (`role="tablist"`), buttons `.d-nav-btn` (+ `.on`), `role="tab"`, `aria-selected`.
- Rendered as the first child of `<main className="stage">` so it stays visible in native/pseudo fullscreen.
- Overlay: `<div className="d-view" data-view={deskView}>` with `.d-view-head` (`h2` + `.d-view-close` ×) rendered in `.stage` only when `deskView !== "chart"`. Contents reuse existing components/props: `Watchlist`, `AlertPanel` + `AlertList`, indicators (`.d-ind`: SMA/EMA/RSI via `toggleIndicator` / `setIndicatorLength`+`clampLength`, Body % + Set → `setBodyOpen(true)`, `CustomIndicatorList {...customListProps}`), `ProfilePanel`.
- New import in ChartApp: `CustomIndicatorList` (already exported from `indicators/CustomIndicatorList.tsx`).
- `DesktopHud` props: `{ title, badge, interval, market, wsEnabled, wsStatus: WsStatus, live, price, change, tone: "up"|"down"|"flat", ohlc: {time,open,high,low,close,volume?} | null, rows: HudIndicatorRow[] }`.
- `HudIndicatorRow`: `{ key, label, error?, onToggleVisible?, onSettings?, onRemove? }` (both exported from `components/desktop/DesktopHud.tsx`).
- Rows (built in ChartApp as `hudRows`): SMA/EMA/RSI (eye and × → `toggleIndicator(key,false)`, gear → `setDeskView("indicators")`); Body % (gear → `setBodyOpen(true)`); enabled custom indicators (eye and × → `patchCustom(item,{enabled:false})`, never delete; gear → `setStudio({editing:item})`); preview row (`"<name> (preview)"`, no buttons).
- Live status: when `wsConfig.enabled`, the existing `.ws-live` markup (same `data-status`/title); otherwise `.d-hud-dot[data-live]`.
- Chevron collapse state persisted in `localStorage` key `ajay-fx.desktop.hudCollapsed` (read in an effect, try/catch).
- Right-axis candle-close countdown (optional) skipped.
- **M3 `DesktopBottomBar`** (`components/desktop/DesktopBottomBar.tsx`, returns a fragment: `.d-bottom` + the open popover) props: `{ symbol, symbols, interval, favourites, onSymbol, onInterval, onFavourites, drawOpen, onDraw, onIndicators, onPine, onAlerts, hasAlert, magnet, onMagnet, grid, onGrid, fullscreen, onFullscreen, onLatest, placing, onPlaceAlert, onClearDrawings, info, clock, canUndo, onUndo }`. Rendered in `<main className="stage">` right after `.chart-wrap`, before the mobile `<ChartBar>`. Triggers carry `data-pop-trigger` so an outside-click close doesn't fight the toggle.
- **M3 popovers** (`components/desktop/DesktopPopovers.tsx`): `SymbolPopover({symbols, active, onSelect, onClose})`, `TimeframePopover({favourites, active, onSelect, onFavourites, onClose})` (custom input via `parseInterval`/`formatInterval`, added to favourites like `TimeframeBar`), `MorePopover({info, clock, placing, onClearDrawings, onPlaceAlert, onClose})`. Root `.d-pop[data-pop="symbol|timeframe|more"]`; close on outside pointerdown and `Esc`.
- "Place alert on chart" toggles `placeArmed` (label becomes "Cancel alert placement" while armed), since the mobile cancel banner is hidden on desktop.
- **`gridVisible`**: optional `PriceChart` prop; new effect after chart creation applies `chart.applyOptions({ grid })` (`#2a2e39` on, transparent off); re-runs on `symbol` / `rsi != null` because the chart is rebuilt then. `deskGrid` state (default off) in ChartApp.
- **Drawing bar**: `<span className="d-grip" aria-hidden="true">⠿</span>` added as first child of `.draw-tools` (only change in `DrawingToolbar.tsx`). Desktop position uses `left: 16px; top: 38%; bottom: auto;` with NO CSS transform, so the dock's inline drag transform keeps working. `.d-grip` is `display: none` by default, shown in the desktop block. `.dp` moved to `bottom: 78px` on desktop to clear the bottom-left pill.
### CSS
- M3 classes (desktop block): `.d-bottom`, `.d-bottom-left/-badge/-center/-right`, `.d-dot`, `.d-pop*`, `.d-grip`, plus `.draw-dock`, `.draw-tools`, `.dp` desktop overrides. Base hide rule now also lists `.d-grip`.
- M2 classes (inside the desktop block): `.d-hud` (display:flex; max-width `max(160px, min(520px, calc(50vw - 252px)))` to stay clear of the nav), `.d-hud-title`, `.d-hud-meta`, `.d-hud-badge`, `.d-hud-dot`, `.d-hud-price(.up/.down)`, `.d-hud-ohlc`, `.d-hud-row`, `.d-hud-label`, `.d-hud-act`, `.d-hud-toggle`; `.d-hud .ws-live` resets margin.
- Appended at the end of `app/globals.css`: base rule `.d-nav, .d-hud, .d-bottom, .d-view, .d-pop { display: none; }` followed by one `@media (min-width: 768px)` block.
- Desktop block hides `.topbar, .toolbar, .readout, .rail, .slot, .chart-fs`; sets `.desk, .workspace, .stage, .chart-wrap` to `#000`; styles `.d-nav*`, `.d-view` (display: flex), `.d-view-head`, `.d-view-close`, `.d-ind*`.
- Existing `@media (max-width: 767px)` blocks untouched.
### PriceChart changes
- Removed `const phone = window.matchMedia(...)`. Lines now: layout background `"#000000"`; `vertLines` / `horzLines` color `"rgba(42, 46, 57, 0)"`; `rightPriceScale.borderColor` `"#1e222d"`; `timeScale.borderColor` `"#1e222d"`. Nothing else changed.

## Guardrails checked
- [x] Mobile (< 768px) unchanged (CSS only in new min-width block; mobile markup untouched; chart palette already matched on phone)
- [x] Pan-lock (startGesture, blockChartEvent, holdChartView, touch-action: none) unchanged
- [x] Twelve Data WS (wsStatus, liveTicks, liveCandle, ws-live) + 5 s refresh still wired (code untouched)
- [x] Pine Studio, built-ins, drawings, alerts, watchlists, push still working (existing components reused with the same props)
- [x] No new npm dependencies; plain CSS only

## Verification
- The bundle has no `package.json` / `node_modules`, so `npx tsc --noEmit && npx vitest run` and `npm run build` were NOT run. Run them in the full repo.
- M1: transpile syntax check of ChartApp.tsx, PriceChart.tsx, DesktopNav.tsx passed; CSS braces balanced. No visual/browser check done.
- M3: transpile syntax check of ChartApp, PriceChart, DrawingToolbar, DesktopBottomBar, DesktopPopovers passed; CSS braces balanced (522/522). `tsc`/`vitest`/`build` NOT run; not browser-tested.
- M2: `tsc`/`vitest`/`build` NOT run (no package.json in bundle). Transpile syntax check of ChartApp.tsx and DesktopHud.tsx passed; CSS braces balanced (484/484). Not browser-tested.

## Next step
- Next milestone: M4
- Files to touch next: app/globals.css, components/ChartApp.tsx, components/desktop/*
- Notes / open issues:
  - `.ws-live` now shows in the HUD on desktop (the top-bar copy stays hidden).
  - Overlays are basic right-side panels; M4 polishes them. Opening Pine Studio from the Indicators overlay leaves the overlay open behind the modal.
  - Run `npx tsc --noEmit && npx vitest run` (and `npm run build`) in the real repo to confirm.
