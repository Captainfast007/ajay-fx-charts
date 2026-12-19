"use client";

// Top-center floating pill navigation (desktop only; hidden by CSS below 768px).

export type DesktopView = "chart" | "watch" | "alerts" | "indicators" | "profile";

const TABS: { id: DesktopView; label: string }[] = [
  { id: "watch", label: "Watchlist" },
  { id: "chart", label: "Chart" },
  { id: "alerts", label: "Alerts" },
  { id: "indicators", label: "Indicators" },
  { id: "profile", label: "Profile" },
];

export function DesktopNav({ view, onView }: { view: DesktopView; onView: (v: DesktopView) => void }) {
  return (
    <div className="d-nav" role="tablist" aria-label="Desktop navigation">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={view === tab.id}
          className={view === tab.id ? "d-nav-btn on" : "d-nav-btn"}
          onClick={() => onView(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
