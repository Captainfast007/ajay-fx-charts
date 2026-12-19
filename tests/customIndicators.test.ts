import { describe,it,expect } from "vitest";
import { normalizeCustomOutput,runCustomIndicator,checkCustomCode } from "@/lib/indicators/custom";
import { syntheticCandles } from "@/lib/indicators/synthetic";
import { ta } from "@/lib/indicators/ta";
describe("custom indicator engine",()=>{
 const candles=syntheticCandles(80);
 it("runs a simple aligned output",()=>{const r=runCustomIndicator("return {lines:[{name:'close',color:'#fff',values:ta.close(candles)}]};",candles,{});expect(r.ok).toBe(true);if(r.ok)expect(r.output.lines?.[0].values).toHaveLength(candles.length);});
 it("normalises non-finite values and pads arrays",()=>{const r=normalizeCustomOutput({lines:[{name:"x",color:"not-a-colour",values:[1,NaN,Infinity]}]},5);expect(r.output.lines?.[0].values).toEqual([1,null,null,null,null]);expect(r.warnings.length).toBeGreaterThan(0);});
 it("rejects forbidden code",()=>{expect(checkCustomCode("return window.location")).toContain("Forbidden");});
 it("returns syntax errors without throwing",()=>{const r=runCustomIndicator("return {",candles,{});expect(r.ok).toBe(false);});
 it("rejects malformed output",()=>{const r=runCustomIndicator("return 42;",candles,{});expect(r.ok).toBe(false);});
});
