import { sma as builtinSma, ema as builtinEma, rsi as builtinRsi } from "@/lib/indicators";
import type { Candle } from "@/lib/types";
import { completedDailyAtr } from "./dailyAtr";

export type Series = (number | null)[];
export type Operand = number | boolean | string | null | Series;
const clean = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const map2 = (a: Operand, b: Operand, fn: (x: any, y: any) => any): any => {
  if (Array.isArray(a) || Array.isArray(b)) {
    const n = Math.max(Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0);
    return Array.from({length:n}, (_,i) => {
      const x = Array.isArray(a) ? a[i] : a, y = Array.isArray(b) ? b[i] : b;
      return x == null || y == null ? null : fn(x,y);
    });
  }
  return a == null || b == null ? null : fn(a,b);
};
const map1 = (a: Operand, fn:(x:any)=>any): any => Array.isArray(a) ? a.map(x => x == null ? null : fn(x)) : a == null ? null : fn(a);
const rolling = (s: Series, len:number, fn:(xs:number[])=>number):Series => s.map((_,i) => {
  if (!Number.isInteger(len) || len < 1 || i+1 < len) return null;
  const xs=s.slice(i-len+1,i+1);
  return xs.some(x=>x==null) ? null : fn(xs as number[]);
});
const source = (c:Candle[], key:string):Series => c.map(x => key==="hl2"?(x.high+x.low)/2:key==="hlc3"?(x.high+x.low+x.close)/3:key==="ohlc4"?(x.open+x.high+x.low+x.close)/4:key==="hlcc4"?(x.high+x.low+2*x.close)/4:clean((x as any)[key]));
const tr = (c:Candle[]):Series => c.map((x,i)=>i===0?x.high-x.low:Math.max(x.high-x.low,Math.abs(x.high-c[i-1].close),Math.abs(x.low-c[i-1].close)));
const rma = (s:Series,len:number):Series => {
 const out:Series=Array(s.length).fill(null); if(len<1||s.length<len)return out;
 let seed=0; for(let i=0;i<len;i++){if(s[i]==null)return out;seed+=s[i]!;}
 let prev=seed/len;out[len-1]=prev;
 for(let i=len;i<s.length;i++){if(s[i]==null){prev=NaN;continue;} if(!Number.isFinite(prev)){const start=i-len+1;const xs=s.slice(start,i+1);if(xs.every(x=>x!=null)){prev=(xs as number[]).reduce((a,b)=>a+b,0)/len;out[i]=prev;}continue;}prev=(prev*(len-1)+s[i]!)/len;out[i]=prev;} return out;
};
const highest=(s:Series,len:number):Series=>rolling(s,len,x=>Math.max(...x));
const lowest=(s:Series,len:number):Series=>rolling(s,len,x=>Math.min(...x));
const change=(s:Series,len=1):Series=>s.map((v,i)=>i<len||v==null||s[i-len]==null?null:v-s[i-len]!);
const cross=(a:Series,b:Series,dir:1|-1|0):boolean[]=>a.map((v,i)=>i===0||v==null||b[i]==null||a[i-1]==null||b[i-1]==null?false:(dir>=0&&v>b[i]!&&a[i-1]!<=b[i-1]!)||(dir<=0&&v<b[i]!&&a[i-1]!>=b[i-1]!));
export const createTa = () => {
 const ta:any = {
  open:(c:Candle[])=>source(c,"open"),high:(c:Candle[])=>source(c,"high"),low:(c:Candle[])=>source(c,"low"),close:(c:Candle[])=>source(c,"close"),
  volume:(c:Candle[])=>c.map(x=>x.volume??0),hl2:(c:Candle[])=>source(c,"hl2"),hlc3:(c:Candle[])=>source(c,"hlc3"),ohlc4:(c:Candle[])=>source(c,"ohlc4"),hlcc4:(c:Candle[])=>source(c,"hlcc4"),
  source:(c:Candle[],k="close")=>source(c,k),time:(c:Candle[])=>c.map(x=>x.time),barIndex:(c:Candle[])=>c.map((_,i)=>i),
  sma:(s:Series,n:number)=>builtinSma(s.map(x=>x??NaN).map(x=>Number.isFinite(x)?x:0),n).map((v,i)=>s.slice(Math.max(0,i-n+1),i+1).some(x=>x==null)?null:v),
  ema:(s:Series,n:number)=>builtinEma(s.map(x=>x??0),n).map((v,i)=>s.slice(0,i+1).some(x=>x==null)?null:v),
  rsi:(s:Series,n:number)=>builtinRsi(s.map(x=>x??0),n).map((v,i)=>s.slice(0,i+1).some(x=>x==null)?null:v),
  rma, wma:(s:Series,n:number)=>rolling(s,n,x=>x.reduce((a,v,i)=>a+v*(i+1),0)/(n*(n+1)/2)),
  vwma:(c:Candle[],s:Series,n:number)=>{const v=c.map(x=>x.volume??0);return s.map((_,i)=>{if(i+1<n)return null;let a=0,b=0;for(let j=i-n+1;j<=i;j++){if(s[j]==null)return null;a+=s[j]!*v[j];b+=v[j];}return b?a/b:null;});},
  vwap:(c:Candle[])=>{let pv=0,v=0;return c.map(x=>{const vol=x.volume??0;pv+=((x.high+x.low+x.close)/3)*vol;v+=vol;return v?pv/v:null;});},
  stdev:(s:Series,n:number)=>rolling(s,n,x=>{const m=x.reduce((a,b)=>a+b,0)/n;return Math.sqrt(x.reduce((a,b)=>a+(b-m)**2,0)/n);}),
  variance:(s:Series,n:number)=>rolling(s,n,x=>{const m=x.reduce((a,b)=>a+b,0)/n;return x.reduce((a,b)=>a+(b-m)**2,0)/n;}),
  highest,lowest,sum:(s:Series,n:number)=>rolling(s,n,x=>x.reduce((a,b)=>a+b,0)),cum:(s:Series)=>{let a=0;return s.map(v=>v==null?null:(a+=v));},
  linreg:(s:Series,n:number,offset=0)=>rolling(s,n,x=>{const xm=(n-1)/2,ym=x.reduce((a,b)=>a+b,0)/n;let num=0,den=0;x.forEach((v,i)=>{num+=(i-xm)*(v-ym);den+=(i-xm)**2;});const slope=den?num/den:0;return ym+slope*((n-1)-offset-xm);}),
  tr,atr:(c:Candle[],n:number)=>rma(tr(c),n),
  dailyAtrCompleted:(c:Candle[],n:number)=>completedDailyAtr(c,n),
  paint:(prev:Operand,next:Operand)=>{
    const n=Math.max(Array.isArray(prev)?prev.length:0,Array.isArray(next)?next.length:0);
    const at=(s:Operand,i:number)=>Array.isArray(s)?s[i]:s;
    const color=(v:unknown)=>typeof v==="string"&&v?v:null;
    if(!n)return color(next)??color(prev);
    return Array.from({length:n},(_,i)=>color(at(next,i))??color(at(prev,i)));
  },
  macd:(s:Series,f=12,sl=26,sg=9)=>{const a=ta.ema(s,f),b=ta.ema(s,sl),m=map2(a,b,(x,y)=>x-y);return {macd:m,signal:ta.ema(m,sg),hist:map2(m,ta.ema(m,sg),(x,y)=>x-y)};},
  stoch:(c:Candle[],n=14)=>{const lo=lowest(source(c,"low"),n),hi=highest(source(c,"high"),n);return map2(map2(source(c,"close"),lo,(x,l)=>x-l),map2(hi,lo,(h,l)=>h-l),(a,b)=>b?100*a/b:null);},
  cci:(c:Candle[],n=20)=>{const tp=source(c,"hlc3"),ma=ta.sma(tp,n);return tp.map((v,i)=>{if(v==null||ma[i]==null||i<n-1)return null;const xs=tp.slice(i-n+1,i+1) as number[];const md=xs.reduce((a,x)=>a+Math.abs(x-ma[i]!),0)/n;return md? (v-ma[i]!)/(.015*md):0;});},
  bb:(s:Series,n:number,m=2)=>{const basis=ta.sma(s,n),sd=ta.stdev(s,n);return {basis,upper:map2(basis,sd,(a,b)=>a+m*b),lower:map2(basis,sd,(a,b)=>a-m*b)};},
  crossover:(a:Series,b:Series|number)=>cross(a,Array.isArray(b)?b:Array(a.length).fill(b),1),crossunder:(a:Series,b:Series|number)=>cross(a,Array.isArray(b)?b:Array(a.length).fill(b),-1),cross:(a:Series,b:Series|number)=>cross(a,Array.isArray(b)?b:Array(a.length).fill(b),0),
  change,rising:(s:Series,n=1)=>s.map((v,i)=>i<n||v==null||s[i-n]==null?false:v>s[i-n]!),falling:(s:Series,n=1)=>s.map((v,i)=>i<n||v==null||s[i-n]==null?false:v<s[i-n]!),
  barssince:(s:(boolean|null)[])=>{let last=-1;return s.map((v,i)=>{if(v)last=i;return last<0?null:i-last;});},
  valuewhen:(cond:(boolean|null)[],s:Series,occ=0)=>{let hits:number[]=[];return cond.map((v,i)=>{if(v)hits.unshift(i);const at=hits[occ];return at==null?null:s[at]??null;});},
  pivothigh:(s:Series,l:number,r:number)=>s.map((_,i)=>{const p=i-r;if(p<l||i+r>=s.length)return null;const v=s[p];return v!=null&&s.slice(p-l,p+r+1).every((x,j)=>x==null||j===l||x<v)?v:null;}),
  pivotlow:(s:Series,l:number,r:number)=>s.map((_,i)=>{const p=i-r;if(p<l||i+r>=s.length)return null;const v=s[p];return v!=null&&s.slice(p-l,p+r+1).every((x,j)=>x==null||j===l||x>v)?v:null;}),
  ref:(s:Series,n:number)=>s.map((_,i)=>i-n<0?null:s[i-n]??null),
  neg:(x:Operand)=>map1(x,(v:any)=>-v),
  nz:(x:Operand,r:any=0)=>Array.isArray(x)?x.map((v:any)=>v==null?r:v):(x==null?r:x),na:(x:Operand)=>Array.isArray(x)?x.map(v=>v==null):x==null,fixnan:(s:Series)=>{let v:number|null=null;return s.map(x=>{if(x!=null)v=x;return v;});},
  op:(a:Operand,b:Operand,op:string)=>map2(a,b,(x,y)=>{const ops:Record<string,()=>any>={"+":()=>x+y,"-":()=>x-y,"*":()=>x*y,"/":()=>y===0?null:x/y,"%":()=>x%y,">":()=>x>y,"<":()=>x<y,">=":()=>x>=y,"<=":()=>x<=y,"==":()=>x===y,"!=":()=>x!==y,"and":()=>Boolean(x&&y),"or":()=>Boolean(x||y)};return ops[op]?.()??null;}),
  add:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x+y),sub:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x-y),mul:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x*y),div:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>y===0?null:x/y),
  gt:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x>y),lt:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x<y),ge:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x>=y),le:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x<=y),eq:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x===y),neq:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>x!==y),and:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>Boolean(x&&y)),or:(a:Operand,b:Operand)=>map2(a,b,(x,y)=>Boolean(x||y)),not:(a:Operand)=>map1(a,x=>!x),ternary:(c:Operand,a:Operand,b:Operand)=>{const n=Math.max(Array.isArray(c)?c.length:0,Array.isArray(a)?a.length:0,Array.isArray(b)?b.length:0);if(!n)return c?(a as any):(b as any);return Array.from({length:n},(_,i)=>{const x=Array.isArray(c)?c[i]:c,y=Array.isArray(a)?a[i]:a,z=Array.isArray(b)?b[i]:b;return x==null?null:x?y:z;});},
  hour:(c:Candle[],tz="UTC")=>c.map(x=>{const d=new Date(x.time*1000);return Number(new Intl.DateTimeFormat("en-US",{timeZone:tz,hour:"2-digit",hourCycle:"h23"}).format(d));}),
  minute:(c:Candle[],tz="UTC")=>c.map(x=>Number(new Intl.DateTimeFormat("en-US",{timeZone:tz,minute:"2-digit"}).format(new Date(x.time*1000)))),
  dayofweek:(c:Candle[],tz="UTC")=>c.map(x=>new Date(new Date(x.time*1000).toLocaleString("en-US",{timeZone:tz})).getDay()),
  color:{red:"#f44336",green:"#4caf50",blue:"#2196f3",orange:"#ff9800",yellow:"#ffeb3b",purple:"#9c27b0",white:"#ffffff",gray:"#808080",aqua:"#00ffff",lime:"#00ff00",fuchsia:"#ff00ff",teal:"#008080",silver:"#c0c0c0",black:"#000000",maroon:"#800000",navy:"#000080",olive:"#808000",new:(c:string,t:number)=>{const hex=c.match(/^#([0-9a-f]{6})$/i)?.[1];return hex?`#${hex}${Math.round((100-Math.max(0,Math.min(100,t)))*2.55).toString(16).padStart(2,"0")}`:c;}},
  math:Object.fromEntries(["abs","round","floor","ceil","sqrt","log"].map(k=>[k,(x:Operand)=>map1(x,(v:any)=>(Math as any)[k](v))])),
 };
 ta.math.max=(a:Operand,b:Operand)=>map2(a,b,Math.max);ta.math.min=(a:Operand,b:Operand)=>map2(a,b,Math.min);ta.math.pow=(a:Operand,b:Operand)=>map2(a,b,Math.pow);
 return Object.freeze(ta);
};
export const ta = createTa();
