# ajay-fx-charts: Claude Code rules

## Desktop UI redesign rules
- At the start of every session, read PROGRESS.md first, then only the spec sections and files named there.
- Work on ONE milestone per session (M1 -> M2 -> M3 -> M4). Do not start the next one unless asked.
- When a milestone is done, update PROGRESS.md: tick it, list files created/modified, record finalized props/CSS contracts, tick the guardrails, and set the next milestone and files to touch.
- Desktop redesign CSS lives ONLY inside a new `@media (min-width: 768px)` block appended at the end of app/globals.css. Never edit the existing `@media (max-width: 767px)` mobile blocks.
- New desktop-only elements are hidden by default (`display: none`) and shown only inside that desktop block.
- Keep the PR #1/#2 pan-lock and drawing behaviour unchanged. Keep Twelve Data WS + 5 s refresh wired.
- Plain CSS only (no Tailwind). No new npm dependencies.
- Do not rescan unrelated files or old chat history.
- If running low on context or usage limit, stop at a clean milestone boundary, update PROGRESS.md, and leave no half-edited broken files.

Next-day pickup prompt:
Read PROGRESS.md and complete only the next unchecked milestone; do not scan unrelated files.
