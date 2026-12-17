"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DrawingTool } from "@/components/drawings/DrawingToolbar";
import type { Drawing, DrawingInput, DrawingPoint } from "@/lib/drawings/model";

type Undo =
  | { type: "add"; id: number }
  | { type: "update"; before: Drawing }
  | { type: "remove"; drawing: Drawing }
  | { type: "clear"; drawings: Drawing[] };

const DEFAULT_STYLE = { color: "#e2b657", lineWidth: 2, fillOpacity: 0.16 };

export function useDrawings(symbol: string, onAlert: (price: number) => Promise<void>) {
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [tool, setTool] = useState<DrawingTool>("cursor");
  const [magnet, setMagnet] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [label, setLabel] = useState("Label");
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [canUndo, setCanUndo] = useState(false);
  const undoRef = useRef<Undo[]>([]);
  const dropped = useRef(new Set<number>());
  const symbolRef = useRef(symbol);
  const drawingsRef = useRef<Drawing[]>([]);
  symbolRef.current = symbol;
  drawingsRef.current = drawings;

  const pushUndo = useCallback((op: Undo) => {
    undoRef.current.push(op);
    if (undoRef.current.length > 40) undoRef.current.shift();
    setCanUndo(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    undoRef.current = [];
    setCanUndo(false);
    setSelectedId(null);
    setDrawings([]);
    void fetch(`/api/drawings?symbol=${symbol}`)
      .then((response) => response.json())
      .then((body: { drawings?: Drawing[] }) => {
        if (!cancelled) setDrawings(body.drawings ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        void undo();
      } else if (event.key === "Escape") {
        if (tool !== "cursor") setTool("cursor");
        if (selectedId != null) setSelectedId(null);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        void removeSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // undo and removeSelected are stable enough via refs of state; rebind each render is fine if we list them.
  });

  const replaceId = useCallback((tempId: number, saved: Drawing) => {
    setDrawings((current) => current.map((drawing) => (drawing.id === tempId ? saved : drawing)));
    setSelectedId((current) => (current === tempId ? saved.id : current));
    for (const op of undoRef.current) {
      if (op.type === "add" && op.id === tempId) op.id = saved.id;
    }
  }, []);

  const addDrawing = useCallback(
    (points: DrawingPoint[], kind: Exclude<DrawingTool, "cursor">) => {
      const tempId = -Date.now() - Math.floor(Math.random() * 1000);
      const input: DrawingInput = {
        symbol,
        kind,
        points,
        color: style.color,
        lineWidth: style.lineWidth,
        fillOpacity: style.fillOpacity,
        text: kind === "text" ? label || "Label" : "",
      };
      const optimistic: Drawing = { ...input, id: tempId };
      setDrawings((current) => [...current, optimistic]);
      setSelectedId(tempId);
      setTool("cursor");
      pushUndo({ type: "add", id: tempId });
      void fetch("/api/drawings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      })
        .then(async (response) => {
          const body = (await response.json()) as { drawing?: Drawing };
          if (!response.ok || !body.drawing) return;
          if (dropped.current.has(tempId)) {
            dropped.current.delete(tempId);
            void fetch(`/api/drawings/${body.drawing.id}`, { method: "DELETE" });
            return;
          }
          replaceId(tempId, body.drawing);
        })
        .catch(() => undefined);
    },
    [label, pushUndo, replaceId, style, symbol],
  );

  const moveDrawing = useCallback(
    (id: number, points: DrawingPoint[], before: DrawingPoint[]) => {
      const previous = drawingsRef.current.find((drawing) => drawing.id === id);
      setDrawings((current) => current.map((drawing) => (drawing.id === id ? { ...drawing, points } : drawing)));
      if (previous) pushUndo({ type: "update", before: { ...previous, points: before } });
      if (id < 0) return;
      void fetch(`/api/drawings/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ points }),
      });
    },
    [pushUndo],
  );

  const patchSelected = useCallback(
    (patch: Partial<Pick<Drawing, "color" | "lineWidth" | "fillOpacity" | "text">>) => {
      if (selectedId == null) {
        setStyle((current) => ({
          color: patch.color ?? current.color,
          lineWidth: patch.lineWidth ?? current.lineWidth,
          fillOpacity: patch.fillOpacity ?? current.fillOpacity,
        }));
        if (patch.text != null) setLabel(patch.text);
        return;
      }
      const previous = drawingsRef.current.find((drawing) => drawing.id === selectedId);
      setDrawings((current) => current.map((drawing) => (drawing.id === selectedId ? { ...drawing, ...patch } : drawing)));
      if (patch.text != null) setLabel(patch.text);
      if (previous) pushUndo({ type: "update", before: previous });
      if (selectedId < 0) return;
      void fetch(`/api/drawings/${selectedId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
    },
    [pushUndo, selectedId],
  );

  const removeSelected = useCallback(async () => {
    if (selectedId == null) return;
    const id = selectedId;
    const removed = drawingsRef.current.find((drawing) => drawing.id === id);
    setDrawings((current) => current.filter((drawing) => drawing.id !== id));
    setSelectedId(null);
    if (!removed) return;
    if (id < 0) dropped.current.add(id);
    pushUndo({ type: "remove", drawing: removed });
    if (id > 0) await fetch(`/api/drawings/${id}`, { method: "DELETE" });
  }, [pushUndo, selectedId]);

  const removeAll = useCallback(async () => {
    const currentSymbol = symbolRef.current;
    const existing = drawingsRef.current;
    setDrawings([]);
    setSelectedId(null);
    if (existing.length === 0) return;
    pushUndo({ type: "clear", drawings: existing });
    await fetch(`/api/drawings?symbol=${currentSymbol}`, { method: "DELETE" });
  }, [pushUndo]);

  const undo = useCallback(async () => {
    const op = undoRef.current.pop();
    setCanUndo(undoRef.current.length > 0);
    if (!op) return;
    if (op.type === "add") {
      setDrawings((current) => current.filter((drawing) => drawing.id !== op.id));
      if (op.id < 0) dropped.current.add(op.id);
      else await fetch(`/api/drawings/${op.id}`, { method: "DELETE" });
      setSelectedId((current) => (current === op.id ? null : current));
      return;
    }
    if (op.type === "update") {
      setDrawings((current) => current.map((drawing) => (drawing.id === op.before.id ? op.before : drawing)));
      if (op.before.id > 0) {
        await fetch(`/api/drawings/${op.before.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            points: op.before.points,
            color: op.before.color,
            lineWidth: op.before.lineWidth,
            fillOpacity: op.before.fillOpacity,
            text: op.before.text,
          }),
        });
      }
      return;
    }
    if (op.type === "remove") {
      const response = await fetch("/api/drawings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(op.drawing),
      });
      const body = (await response.json()) as { drawing?: Drawing };
      if (body.drawing) setDrawings((current) => [...current, body.drawing as Drawing]);
      return;
    }
    for (const drawing of op.drawings) {
      const response = await fetch("/api/drawings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(drawing),
      });
      const body = (await response.json()) as { drawing?: Drawing };
      if (body.drawing) setDrawings((current) => [...current, body.drawing as Drawing]);
    }
  }, []);

  const selected = drawings.find((drawing) => drawing.id === selectedId) ?? null;

  return {
    drawings,
    tool,
    setTool,
    magnet,
    setMagnet,
    selectedId,
    setSelectedId,
    selected,
    label: selected?.kind === "text" ? selected.text : label,
    canUndo,
    style,
    addDrawing,
    moveDrawing,
    patchSelected,
    removeSelected,
    removeAll,
    undo,
    createAlertAtSelected: () => {
      if (selected?.kind === "hline") return onAlert(selected.points[0].price);
      return Promise.resolve();
    },
  };
}
