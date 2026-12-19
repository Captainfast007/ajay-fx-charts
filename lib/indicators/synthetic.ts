import type { Candle } from "@/lib/types";
/** Deterministic OHLCV data for compiler/runner tests; oldest candle first. */
export function syntheticCandles(count=300, startTime=1_700_000_000, intervalSeconds=3600):Candle[]{
 return Array.from({length:Math.max(0,Math.floor(count))},(_,i)=>{
  const base=100+i*.08+Math.sin(i/8)*2+Math.cos(i/19);
  const open=base+Math.sin(i*1.7)*.35,close=base+Math.cos(i*1.3)*.45;
  return {time:startTime+i*intervalSeconds,open,high:Math.max(open,close)+.4+(i%5)*.03,low:Math.min(open,close)-.35-(i%3)*.04,close,volume:1000+(i*37)%700};
 });
}
