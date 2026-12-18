import type { Candle } from "@/lib/types";
import type { CustomInputValues, CustomOutput, CustomLineOutput, CustomHistogramOutput, CustomHLine, CustomMarker, CustomZone } from "./types";
import { createTa } from "./ta";

export type RunOptions = { timeoutMs?: number; now?: () => number };
export type RunResult = {ok:true;output:CustomOutput;warnings:string[];ms:number}|{ok:false;error:{message:string;kind:"syntax"|"runtime"|"timeout"|"output"}};
const MAX_CODE=60*1024;
const FORBIDDEN = /\b(?:window|document|globalThis|self|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|navigator|location|import|require|process|eval|Function|constructor|__proto__|prototype|setTimeout|setInterval|queueMicrotask|Worker)\b/g;
function stripStrings(s:string){return s.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, m=>" ".repeat(m.length)).replace(/\/\*[\s\S]*?\*\//g,m=>m.replace(/[^\n]/g," ")).replace(/\/\/[^\n]*/g,m=>" ".repeat(m.length));}
export function checkCustomCode(code:string):string|null {
 if(typeof code!=="string"||code.length>MAX_CODE)return "Code exceeds the 60 KB limit.";
 const hit=FORBIDDEN.exec(stripStrings(code)); FORBIDDEN.lastIndex=0;
 return hit?`Forbidden identifier: ${hit[0]}`:null;
}
const COLOR=/^(#[\da-f]{3}(?:[\da-f]{3})?(?:[\da-f]{2})?|rgba?\([\d.,%\s]+\)|[a-z]+)$/i;
const PALETTE=["#2962ff","#26a69a","#ef5350","#ab47bc","#ffca28","#78909c"];
const validColor=(v:any):v is string=>typeof v==="string"&&COLOR.test(v.trim());
const finite=(v:any):number|null=>typeof v==="number"&&Number.isFinite(v)?v:null;
function arr<T>(v:any,n:number,convert:(x:any)=>T):T[]{const a=Array.isArray(v)?v:[];return Array.from({length:n},(_,i)=>convert(a[i]));}
export function normalizeCustomOutput(raw:any,n:number):{output:CustomOutput;warnings:string[]} {
 const warnings:string[]=[];const out:CustomOutput={};
 if(Array.isArray(raw))raw={lines:[{name:"Output",color:PALETTE[0],values:raw}]};
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Indicator must return an output object or a numeric array.");
 const take=(key:string,limit:number)=>{const a=raw[key];if(a==null)return [];if(!Array.isArray(a)){warnings.push(`${key} was dropped: expected an array.`);return [];}if(a.length>limit)warnings.push(`${key} was capped at ${limit} items.`);return a.slice(0,limit);};
 out.lines=take("lines",20).flatMap((x:any,i:number)=>{if(!x||typeof x.name!=="string"||!Array.isArray(x.values)){warnings.push(`Line ${i+1} was dropped.`);return [];}return [{name:x.name.slice(0,100),color:validColor(x.color)?x.color:(x.color!=null&&warnings.push(`Line ${i+1} colour ${JSON.stringify(x.color)} is invalid; using a default.`),PALETTE[i%PALETTE.length]),lineWidth:[1,2,3,4].includes(x.lineWidth)?x.lineWidth:2,lineStyle:["solid","dashed","dotted"].includes(x.lineStyle)?x.lineStyle:"solid",lineType:x.lineType==="step"?"step":"simple",pointsVisible:!!x.pointsVisible,pane:x.pane==="sub"?"sub":"main",values:arr(x.values,n,finite)} as CustomLineOutput];});
 out.histograms=take("histograms",10).flatMap((x:any,i:number)=>{if(!x||!Array.isArray(x.values)){warnings.push(`Histogram ${i+1} was dropped.`);return [];}return [{name:typeof x.name==="string"?x.name:"Histogram",color:validColor(x.color)?x.color:PALETTE[i%PALETTE.length],pane:x.pane==="sub"?"sub":"main",values:arr(x.values,n,(v:any)=>{const z=typeof v==="object"&&v!==null?v.value:v;return {value:finite(z),...(validColor(v?.color)?{color:v.color}:{})};})} as CustomHistogramOutput];});
 out.hlines=take("hlines",20).flatMap((x:any)=>finite(x?.price)==null?[]:[{price:x.price,color:validColor(x.color)?x.color:PALETTE[0],...(typeof x.title==="string"?{title:x.title.slice(0,100)}:{}),lineStyle:["solid","dashed","dotted"].includes(x.lineStyle)?x.lineStyle:"solid",pane:x.pane==="sub"?"sub":"main"} as CustomHLine]);
 out.markers=take("markers",2000).flatMap((x:any)=>Number.isInteger(x?.index)&&x.index>=0&&x.index<n&&["aboveBar","belowBar","inBar"].includes(x.position)&&["arrowUp","arrowDown","circle","square"].includes(x.shape)?[{index:x.index,position:x.position,shape:x.shape,color:validColor(x.color)?x.color:PALETTE[0],...(typeof x.text==="string"?{text:x.text.slice(0,50)}:{})} as CustomMarker]:[]);
 if((raw.markers?.length??0)>2000)warnings.push("Markers were capped at 2000.");
 for(const k of ["barColors","bgColors"] as const)if(raw[k]!=null)out[k]=arr(raw[k],n,v=>v==null?null:validColor(v)?v:(warnings.push(`Invalid ${k} colour replaced with null.`),null));
 out.zones=take("zones",500).flatMap((x:any)=>{if(!x||![x.startIndex,x.endIndex,x.top,x.bottom].every((v:any)=>Number.isFinite(v))||!validColor(x.fillColor))return [];let a=Math.max(0,Math.min(n-1,Math.trunc(x.startIndex))),b=Math.max(0,Math.min(n-1,Math.trunc(x.endIndex)));if(a>b)[a,b]=[b,a];return [{startIndex:a,endIndex:b,top:Math.max(x.top,x.bottom),bottom:Math.min(x.top,x.bottom),fillColor:x.fillColor,borderColor:validColor(x.borderColor)?x.borderColor:undefined,label:typeof x.label==="string"?x.label.slice(0,80):undefined,extendRight:!!x.extendRight} as CustomZone];});
 if((raw.zones?.length??0)>500)warnings.push("Zones were capped at 500.");
 out.fills=take("fills",20).flatMap((x:any)=>typeof x?.lineA==="string"&&typeof x?.lineB==="string"&&validColor(x.color)?[{lineA:x.lineA,lineB:x.lineB,color:x.color}]:[]);
 for(const k of ["lines","histograms","hlines","markers","zones","fills"] as const)if(out[k]?.length===0)delete out[k];
 return {output:out,warnings};
}
/** Guardrails reduce accidental damage; new Function is not a security sandbox. Only trusted, owner-authored code should run. */
export function runCustomIndicator(code:string,candles:Candle[],inputs:CustomInputValues,opts:RunOptions={}):RunResult {
 const start=(opts.now??Date.now)();const issue=checkCustomCode(code);if(issue)return {ok:false,error:{message:issue,kind:"syntax"}};
 try {
  const frozenCandles=Object.freeze(candles.map(c=>Object.freeze({...c})));
  const frozenTa=createTa();
  const shadows=["window","document","globalThis","self","fetch","XMLHttpRequest","WebSocket","localStorage","sessionStorage","indexedDB","navigator","location","process","require"];
  const fn=new Function("candles","inputs","ta","helpers",...shadows,`"use strict";\n${code}`);
  const raw=fn(frozenCandles,Object.freeze({...inputs}),frozenTa,Object.freeze({}),...shadows.map(()=>undefined));
  const ms=(opts.now??Date.now)()-start;
  if(ms>(opts.timeoutMs??1500))return {ok:false,error:{message:`Execution exceeded ${opts.timeoutMs??1500} ms.`,kind:"timeout"}};
  const normalized=normalizeCustomOutput(raw,candles.length);
  return {ok:true,output:normalized.output,warnings:normalized.warnings,ms};
 } catch(e) {return {ok:false,error:{message:e instanceof Error?e.message:String(e),kind:e instanceof SyntaxError?"syntax":e instanceof TypeError?"output":"runtime"}};}
}
