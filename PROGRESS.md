# PROGRESS: Desktop UI Redesign (TradingView-style full-bleed)

Spec: milestone files desktop-M1 … desktop-M4. Base: origin/main e735fec.

## Milestones
- [x] M1: Desktop shell, full-bleed black canvas, top-center floating pill navigation
- [ ] M2: Top-left compact HUD overlay + right-axis live price polish
- [ ] M3: Floating bottom controls + draggable desktop favourites drawing bar
- [ ] M4: Polish, overlay styling, keyboard shortcuts, responsive checks, full verification

## Files created / modified
- Created: `components/desktop/DesktopNav.tsx`
- Modified: `components/ChartApp.tsx`, `components/PriceChart.tsx` (palette lines only), `app/globals.css` (appended only), `PROGRESS.md`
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
### CSS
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
- Done here: TypeScript syntax check (transpile) of ChartApp.tsx, PriceChart.tsx, DesktopNav.tsx passed; CSS braces balanced (463/463). No visual/browser check done.

## Next step
- Next milestone: M2
- Files to touch next: components/desktop/DesktopHud.tsx, components/ChartApp.tsx, app/globals.css
- Notes / open issues:
  - The `.ws-live` badge is hidden with the top bar on desktop until M2 moves it into the HUD (the WS itself keeps running).
  - Overlays are basic right-side panels; M4 polishes them. Opening Pine Studio from the Indicators overlay leaves the overlay open behind the modal.
  - Run `npx tsc --noEmit && npx vitest run` (and `npm run build`) in the real repo to confirm.
