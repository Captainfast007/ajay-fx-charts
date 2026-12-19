import { describe, expect, it } from "vitest";
import { defaultValues, parseStudioImport, previewOf, stripFences } from "@/lib/indicators/studioImport";

describe("studio import", () => {
  it("strips code fences", () => {
    expect(stripFences("```json\n{\"a\":1}\n```")).toBe('{"a":1}');
    expect(stripFences("plain")).toBe("plain");
  });

  it("unpacks the JSON object from Claude", () => {
    const text = "```json\n" + JSON.stringify({
      name: " My SMA ",
      overlay: false,
      inputs: [{ key: "length", label: "Length", type: "int", default: 20 }, { key: "bad key", type: "int", default: 1 }],
      code: "return {};",
      warnings: ["approx"],
    }) + "\n```";
    const r = parseStudioImport(text);
    expect(r.kind).toBe("json");
    expect(r.name).toBe("My SMA");
    expect(r.overlay).toBe(false);
    expect(r.code).toBe("return {};");
    expect(r.inputs).toEqual([{ key: "length", label: "Length", type: "int", default: 20 }]);
    expect(r.warnings).toContain("approx");
  });

  it("imports plain or fenced JS as code", () => {
    expect(parseStudioImport("```js\nreturn { lines: [] };\n```")).toMatchObject({ kind: "code", code: "return { lines: [] };" });
    expect(parseStudioImport("{ not json").kind).toBe("code");
  });

  it("fills values from defaults and builds a preview", () => {
    const inputs = [{ key: "n", label: "N", type: "int" as const, default: 14 }];
    expect(defaultValues(inputs, { n: 3, stale: 1 })).toEqual({ n: 3 });
    expect(defaultValues(inputs, { n: "x" })).toEqual({ n: 14 });
    const p = previewOf({ name: "", overlay: true, code: "return {};", inputs, values: {} });
    expect(p).toMatchObject({ id: 0, name: "Preview", enabled: true, values: { n: 14 } });
  });
});
