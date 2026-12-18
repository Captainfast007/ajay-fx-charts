// Shared types for the custom indicator engine. Pure types, no DOM or runtime dependencies,
// so API routes, stores, the compiler and vitest can all import this file.

export type CustomInputType = "int" | "float" | "bool" | "string" | "source" | "color";

export type CustomInputDef = {
  /** Valid JS identifier, unique within an indicator. */
  key: string;
  label: string;
  type: CustomInputType;
  default: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  /** For string dropdowns / source choices. */
  options?: string[];
};

export type CustomInputValues = Record<string, number | boolean | string>;

export type CustomIndicator = {
  id: number;
  /** 1..60 chars. */
  name: string;
  /** true = main price pane, false = separate sub-pane. */
  overlay: boolean;
  pineSource: string | null;
  /** Body of `compute(candles, inputs, ta)`. Must `return` an output object. */
  code: string;
  inputs: CustomInputDef[];
  /** Current user values (defaults merged). */
  values: CustomInputValues;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Payload for creating an indicator (`upsertCustomIndicator` without an `id`). */
export type CustomIndicatorInput = {
  name: string;
  overlay: boolean;
  pineSource?: string | null;
  code: string;
  inputs: CustomInputDef[];
  values?: CustomInputValues;
  enabled?: boolean;
};

/** Payload for `upsertCustomIndicator`: creates when `id` is absent, updates (any subset) when present. */
export type CustomIndicatorUpsert =
  | ({ id?: undefined } & CustomIndicatorInput)
  | ({ id: number } & Partial<CustomIndicatorInput>);

export type LineStyleName = "solid" | "dashed" | "dotted";
export type CustomPane = "main" | "sub";

export type CustomLineOutput = {
  name: string;
  color: string;
  lineWidth?: 1 | 2 | 3 | 4;
  lineStyle?: LineStyleName;
  lineType?: "simple" | "step";
  pointsVisible?: boolean;
  pane?: CustomPane;
  values: (number | null)[];
};

export type CustomHistogramOutput = {
  name: string;
  color?: string;
  pane?: CustomPane;
  values: { value: number | null; color?: string }[];
};

export type CustomHLine = {
  price: number;
  color?: string;
  title?: string;
  lineStyle?: LineStyleName;
  pane?: CustomPane;
};

export type CustomMarker = {
  index: number;
  position: "aboveBar" | "belowBar" | "inBar";
  shape: "arrowUp" | "arrowDown" | "circle" | "square";
  color: string;
  text?: string;
};

export type CustomZone = {
  startIndex: number;
  endIndex: number;
  top: number;
  bottom: number;
  fillColor: string;
  borderColor?: string;
  label?: string;
  extendRight?: boolean;
};

export type CustomFill = { lineA: string; lineB: string; color: string };

export type CustomOutput = {
  lines?: CustomLineOutput[];
  histograms?: CustomHistogramOutput[];
  hlines?: CustomHLine[];
  markers?: CustomMarker[];
  barColors?: (string | null)[];
  /** bgcolor(): background colour per bar, rendered as vertical bands behind the candles. */
  bgColors?: (string | null)[];
  zones?: CustomZone[];
  /** Optional fills between two line outputs, e.g. Bollinger bands. */
  fills?: CustomFill[];
};
