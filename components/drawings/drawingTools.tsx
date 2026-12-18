"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { DrawingKind } from "@/lib/drawings/model";

/**
 * Catalogue of the tools shown in the Drawings picker and the floating favourites bar.
 * Adding a tool later (long, short, circle...) is one entry here plus its icon.
 */
export type ToolTab = "lines" | "fib" | "shapes" | "annotation";

export const TOOL_TABS: { id: ToolTab; label: string }[] = [
  { id: "lines", label: "Lines" },
  { id: "fib", label: "Fib & Projection" },
  { id: "shapes", label: "Geometric shapes" },
  { id: "annotation", label: "Annotation" },
];

export type ToolInfo = { id: DrawingKind; label: string; tab: ToolTab; icon: ReactNode };

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const TOOL_CATALOG: ToolInfo[] = [
  {
    id: "trend",
    label: "Trend line",
    tab: "lines",
    icon: (
      <Icon>
        <circle cx="5" cy="19" r="2.3" />
        <circle cx="19" cy="5" r="2.3" />
        <path d="M6.7 17.3 17.3 6.7" />
      </Icon>
    ),
  },
  {
    id: "ray",
    label: "Ray",
    tab: "lines",
    icon: (
      <Icon>
        <circle cx="5" cy="12" r="2.3" />
        <path d="M7.3 12H22" />
      </Icon>
    ),
  },
  {
    id: "hline",
    label: "Horizontal line",
    tab: "lines",
    icon: (
      <Icon>
        <path d="M2 12h7.7M14.3 12H22" />
        <circle cx="12" cy="12" r="2.3" />
      </Icon>
    ),
  },
  {
    id: "fib",
    label: "Fib retracement",
    tab: "fib",
    icon: (
      <Icon>
        <path d="M3 4h18M3 9h14.7M3 14h18M8.7 19H21" />
        <circle cx="20" cy="9" r="2.3" />
        <circle cx="5" cy="19" r="2.3" />
      </Icon>
    ),
  },
  {
    id: "rect",
    label: "Rectangle",
    tab: "shapes",
    icon: (
      <Icon>
        <path d="M7.3 5h9.4M7.3 19h9.4M5 7.3v9.4M19 7.3v9.4" />
        <circle cx="5" cy="5" r="2.3" />
        <circle cx="19" cy="5" r="2.3" />
        <circle cx="5" cy="19" r="2.3" />
        <circle cx="19" cy="19" r="2.3" />
      </Icon>
    ),
  },
  {
    id: "text",
    label: "Text",
    tab: "annotation",
    icon: (
      <Icon>
        <path d="M5 7V4.5h14V7M12 4.5V20M8.5 20h7" />
      </Icon>
    ),
  },
];

export function toolInfo(id: string): ToolInfo | undefined {
  return TOOL_CATALOG.find((tool) => tool.id === id);
}

/** Starred by default, in bar order. */
export const DEFAULT_FAVORITES: DrawingKind[] = ["fib", "text", "trend", "hline", "ray", "rect"];

const STORAGE_KEY = "ajayfx.drawing.favorites.v1";

function cleanFavorites(value: unknown): DrawingKind[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const out: DrawingKind[] = [];
  for (const item of value) {
    if (typeof item !== "string" || seen.has(item)) continue;
    const info = toolInfo(item);
    if (!info) continue;
    seen.add(item);
    out.push(info.id);
  }
  return out;
}

/** Starred tools, persisted in localStorage. Starts on the defaults so server and client markup match. */
export function useFavoriteTools() {
  const [favorites, setFavorites] = useState<DrawingKind[]>(DEFAULT_FAVORITES);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const stored = cleanFavorites(JSON.parse(raw));
      if (stored) setFavorites(stored);
    } catch {
      /* private mode or bad JSON: keep the defaults */
    }
  }, []);

  const toggle = useCallback((id: DrawingKind) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: the change still applies for this session */
      }
      return next;
    });
  }, []);

  return { favorites, toggle };
}
