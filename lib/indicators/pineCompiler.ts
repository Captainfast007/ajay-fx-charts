import type { CustomInputDef } from "./types";
import { translateExpression } from "./pineExpr";
export type PineDiagnostic={line:number;column?:number;message:string;feature?:string};
export type PineCompileResult=
 | {ok:true;name:string;overlay:boolean;inputs:CustomInputDef[];code:string;warnings:string[];unsupportedFeatures:PineDiagnostic[]}
 | {ok:false;errors:PineDiagnostic[];warnings:string[];unsupportedFeatures:PineDiagnostic[]};
export const PINE_TEMPLATES=[
{id:"ema-crossover",title:"EMA Crossover",source:`//@version=5
indicator("EMA Crossover", overlay=true)
fastLen = input.int(9, "Fast Length", minval=1)
slowLen = input.int(21, "Slow Length", minval=1)
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, title="Fast EMA", color=color.green, linewidth=2)
plot(slow, title="Slow EMA", color=color.orange, linewidth=2)
plotshape(ta.crossover(fast, slow), title="Buy", location=location.belowbar, color=color.green, style=shape.triangleup)
plotshape(ta.crossunder(fast, slow), title="Sell", location=location.abovebar, color=color.red, style=shape.triangledown)`},
{id:"rsi-overbought-oversold",title:"RSI Overbought/Oversold",source:`//@version=5
indicator("RSI", overlay=false)
length = input.int(14, "Length", minval=1)
src = input.source(close, "Source")
r = ta.rsi(src, length)
plot(r, title="RSI", color=color.purple)
hline(70, title="Overbought", color=color.red)
hline(30, title="Oversold", color=color.green)
plotshape(r > 70, title="Overbought", location=location.abovebar, color=color.red, style=shape.circle)\nplotshape(r < 30, title="Oversold", location=location.belowbar, color=color.green, style=shape.circle)`},
{id:"bollinger-bands",title:"Bollinger Bands",source:`//@version=5
indicator("Bollinger Bands", overlay=true)
length = input.int(20, "Length", minval=1)
mult = input.float(2.0, "Multiplier", minval=0.1, step=0.1)
[basis, upper, lower] = ta.bb(close, length, mult)
plot(basis, title="Basis", color=color.blue)
plot(upper, title="Upper", color=color.orange)
plot(lower, title="Lower", color=color.orange)`},
{id:"candle-body-14d-atr",title:"Candle Body % + 14D ATR Highlighter",source:`//@version=5
indicator("Candle Body % + 14D ATR Highlighter", overlay=true)

range1_min = input.int(1, title="Range 1 Min (%)", minval=0, maxval=100)
range1_max = input.int(49, title="Range 1 Max (%)", minval=0, maxval=100)
range2_min = input.int(50, title="Range 2 Min (%)", minval=0, maxval=100)
range2_max = input.int(69, title="Range 2 Max (%)", minval=0, maxval=100)
range3_min = input.int(70, title="Range 3 Min (%)", minval=0, maxval=100)
range3_max = input.int(100, title="Range 3 Max (%)", minval=0, maxval=100)

color1_up = input.color(color.green, title="Range 1 Up Color")
color1_down = input.color(color.red, title="Range 1 Down Color")
color2_up = input.color(color.lime, title="Range 2 Up Color")
color2_down = input.color(color.maroon, title="Range 2 Down Color")
color3_up = input.color(color.teal, title="Range 3 Up Color")
color3_down = input.color(color.purple, title="Range 3 Down Color")

whiteBodyMin = input.float(67, title="White Body Min (%)", minval=0, maxval=100)
whiteAtrMult = input.float(1.0, title="White Body vs Daily ATR", minval=0, step=0.1)
atrLen = input.int(14, title="Daily ATR Length", minval=1)

bodySize = math.abs(close - open)
candleSize = high - low
bodyRatioPercent = candleSize > 0 ? (bodySize / candleSize) * 100 : 0
isUpCandle = close >= open

inRange1 = bodyRatioPercent >= range1_min and bodyRatioPercent <= range1_max
inRange2 = bodyRatioPercent >= range2_min and bodyRatioPercent <= range2_max
inRange3 = bodyRatioPercent >= range3_min and bodyRatioPercent <= range3_max

rangeColor = inRange3 ? (isUpCandle ? color3_up : color3_down) : inRange2 ? (isUpCandle ? color2_up : color2_down) : inRange1 ? (isUpCandle ? color1_up : color1_down) : na

dailyAtr = request.security(syminfo.tickerid, "D", ta.atr(atrLen)[1])
isWhite = bodyRatioPercent >= whiteBodyMin and not na(dailyAtr) and bodySize > whiteAtrMult * dailyAtr
barcolor(isWhite ? color.white : rangeColor)`}
];
const unsupported:[RegExp,string][]=[
[/\brequest\s*\.\s*(?!security\b)\w+/,"request.*"],[/\b(?:box|line|table|label)\s*\.\s*\w+/,"drawing objects"],[/\b(?:array|matrix|map)\s*\.\s*\w+/,"collections"],[/^\s*type\s+\w+/m,"user-defined type"],[/\bmethod\s+\w+/,"methods"],[/=>/,"user-defined functions"],[/\b(?:for|while)\s+\w+/,"loops"],[/\bswitch\b/,"switch"],[/\bstrategy\s*\(/,"strategy"],[/\bstrategy\s*\.\s*\w+/,"strategy.*"],[/\b(?:alertcondition|alert)\s*\(/,"alerts"],[/^\s*(?:library|import)\b/m,"library/import"]
];
const diag=(source:string,index:number,message:string,feature?:string):PineDiagnostic=>{const before=source.slice(0,index),line=before.split("\n").length,column=index-(before.lastIndexOf("\n")+1)+1;return {line,column,message,...(feature?{feature}:{})};};
const PINE_COLORS:Record<string,string>={red:"#f44336",green:"#4caf50",blue:"#2196f3",orange:"#ff9800",yellow:"#ffeb3b",purple:"#9c27b0",white:"#ffffff",gray:"#808080",aqua:"#00ffff",lime:"#00ff00",fuchsia:"#ff00ff",teal:"#008080",silver:"#c0c0c0",black:"#000000",maroon:"#800000",navy:"#000080",olive:"#808000"};
const pineColor=(value:string)=>{const named=value.startsWith("color.")?PINE_COLORS[value.slice(6)]:undefined;return named??value;};
const argParts=(s:string)=>{const a:string[]=[];let start=0,depth=0,q="";for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c===q&&s[i-1]!=="\\")q="";continue;}if(c==='"'||c==="'"){q=c;continue;}if("([{".includes(c))depth++;if(")]}".includes(c))depth--;if(c===","&&depth===0){a.push(s.slice(start,i).trim());start=i+1;}}if(s.slice(start).trim())a.push(s.slice(start).trim());return a;};
const named=(args:string[],key:string,idx:number,def?:string)=>{const n=args.find(x=>new RegExp("^"+key+"\\s*=").test(x));return n?n.slice(n.indexOf("=")+1).trim():args.filter(x=>!x.includes("="))[idx]??def;};

/** True when a translated expression reads an earlier value of `id` (directly or via ta.ref). */
function referencesSelf(id:string,expr:string):boolean{
 const e=id.replace(/[$]/g,"\$");
 return new RegExp("(?<![\\w$.])"+e+"(?![\\w$])").test(expr);
}
/** Bar-by-bar evaluation for recursive reassignment such as v := nz(v[1]) + close. */
function loopAssign(id:string,expr:string):string{
 const tmp="__rec_";
 const bar=toBarExpr(expr).split("__at("+id+",").join("__at("+tmp+",");
 return "{const "+tmp+"=seriesOf("+id+",n);for(let i=0;i<n;i++){"+tmp+"[i]="+bar+";}"+id+"="+tmp+";}";
}
const VECTOR_SAFE=/^(?:ta\.(?:add|sub|mul|div|gt|lt|ge|le|eq|neq|and|or|not|neg|ternary|nz|na|fixnan|ref|op)|Math\.\w+)$/;
/** Convert a vector expression into a per-bar expression using __at(series, i, k). Non element-wise calls are hoisted and indexed. */
function toBarExpr(expr:string):string{
 // Token-free recursive descent over the generated JS subset: calls, identifiers, literals, arrays.
 let p=0;
 const ws=()=>{while(p<expr.length&&/\s/.test(expr[p]))p++;};
 function parse():string{
  ws();
  const c=expr[p];
  if(c==="["||c==="("){const open=c,close=c=="["?"]":")";p++;const items:string[]=[];ws();if(expr[p]!==close){for(;;){items.push(parse());ws();if(expr[p]===","){p++;continue;}break;}}ws();p++;return open==="["?("__at(["+items.join(",")+"],i)"):("("+items.join(",")+")");}
  if(c==="\""||c==="'"){let j=p+1;while(j<expr.length&&expr[j]!==c)j+=expr[j]==="\\"?2:1;const s=expr.slice(p,j+1);p=j+1;return s;}
  const num=/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(expr.slice(p));if(num){p+=num[0].length;return num[0];}
  const id=/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/.exec(expr.slice(p));
  if(!id)throw new Error("bad");
  p+=id[0].length;ws();
  if(expr[p]==="("){
   p++;const args:string[]=[];const rawArgs:string[]=[];ws();
   if(expr[p]!==")"){for(;;){const start=p;const a=parse();args.push(a);rawArgs.push(expr.slice(start,p));ws();if(expr[p]===","){p++;continue;}break;}}
   ws();p++;
   const fn=id[0];
   if(fn==="ta.ref"){return "__at("+rawArgs[0]+",i,"+(rawArgs[1]??"1")+")";}
   if(VECTOR_SAFE.test(fn))return fn+"("+args.join(",")+")";
   if(fn==="ta.math.abs"||fn.startsWith("ta.math."))return fn+"("+args.join(",")+")";
   return "__at("+fn+"("+rawArgs.map(x=>x.trim()).join(",")+"),i)";
  }
  const name=id[0];
  if(["null","true","false","undefined","n","candles","inputs"].includes(name)||name.startsWith("inputs.")||name.startsWith("ta.color"))return name;
  return "__at("+name+",i)";
 }
 return parse();
}

export function compilePine(source:string):PineCompileResult{
 const warnings:string[]=[],unsupportedFeatures:PineDiagnostic[]=[],errors:PineDiagnostic[]=[];
 if(typeof source!=="string")return {ok:false,errors:[{line:1,message:"Pine source must be text."}],warnings,unsupportedFeatures};
 if(source.length>40000)return {ok:false,errors:[{line:1,message:"Pine source exceeds the 40,000 character limit."}],warnings,unsupportedFeatures};
 for(const [re,feature] of unsupported){let m:RegExpExecArray|null;while((m=re.exec(source))){unsupportedFeatures.push(diag(source,m.index,`Unsupported Pine feature: ${feature}.`,feature));if(!re.global)break;}}
 const lines=source.split(/\r?\n/);let name="Custom indicator",overlay=false,hasHeader=false;const inputs:CustomInputDef[]=[],decls:string[]=[],outs:any={lines:[],histograms:[],hlines:[],markers:[],barColors:null,bgColors:null,fills:[]};const declared=new Set<string>();const sourceInputs=new Set<string>();
 const expression=(text:string,line:number):string=>{try{return translateExpression(text,{sourceInputs,onIdentifier:(id)=>{if(!declared.has(id))errors.push({line,message:"Unknown identifier '"+id+"'."});}});}catch(e){errors.push({line,message:"Invalid expression: "+(e instanceof Error?e.message:String(e))});return "null";}};
 const resolve=(text:string,line:number)=>expression(text,line);
 for(let li=0;li<lines.length;li++){
  let raw=lines[li],s=raw.trim();if(!s||s.startsWith("//"))continue;
  if(/^\/\/@version=/.test(s)){const v=Number(s.split("=")[1]);if(v!==5)warnings.push(`Line ${li+1}: Pine v${v} accepted with v5-subset semantics.`);continue;}
  const hm=s.match(/^(?:indicator|study)\s*\((.*)\)\s*$/);if(hm){hasHeader=true;const a=argParts(hm[1]);name=String(named(a,"shorttitle",1,named(a,"title",0,'"Custom indicator"'))).replace(/^["']|["']$/g,"")||"Custom indicator";overlay=named(a,"overlay",2,"false")==="true";continue;}
  if(/^(?:indicator|study)\s*\(/.test(s))continue;
  const inputMatch=s.match(/^([A-Za-z_]\w*)\s*=\s*input(?:\.(int|float|bool|string|color|source))?\s*\((.*)\)\s*$/);
  if(inputMatch){const [,key,kind0,argText]=inputMatch;const a=argParts(argText);const kind=kind0??"float";const rawDefault=named(a,"defval",0,kind==="bool"?"false":kind==="string"||kind==="color"||kind==="source"?'"close"':"0");const def=rawDefault.replace(/^["']|["']$/g,"");const type=(kind==="int"?"int":kind==="bool"?"bool":kind==="string"?"string":kind==="color"?"color":kind==="source"?"source":"float") as CustomInputDef["type"];const label=(named(a,"title",1,`"${key}"`)??key).replace(/^["']|["']$/g,"");const d:any=type==="int"||type==="float"?Number(def):type==="bool"?def==="true":type==="color"?pineColor(def):def;const item:CustomInputDef={key,label,type,default:d,...(named(a,"minval",2)?{min:Number(named(a,"minval",2))}:{}),...(named(a,"maxval",3)?{max:Number(named(a,"maxval",3))}:{}),...(named(a,"step",4)?{step:Number(named(a,"step",4))}:{})};if(type==="source")item.options=["close","open","high","low","hl2","hlc3","ohlc4"];inputs.push(item);declared.add(key);if(type==="source")sourceInputs.add(key);decls.push(`const ${key} = inputs.${key} ?? ${JSON.stringify(d)};`);if(type==="source")decls[decls.length-1]=`const ${key} = ta.source(candles, inputs.${key} ?? ${JSON.stringify(d)});`;continue;}
  const reassign=s.match(/^([A-Za-z_]\w*)\s*:=\s*(.+)$/);
  if(reassign){const [,id,rhs]=reassign;if(!declared.has(id)){errors.push({line:li+1,message:"Cannot assign to undeclared '"+id+"' with :=."});continue;}{const value=resolve(rhs,li+1);decls.push(referencesSelf(id,value)?loopAssign(id,value):(id+" = "+value+";"));}continue;}
  const singleIf=s.match(/^([A-Za-z_]\w*)\s*=\s*if\s+(.+)$/);
  if(singleIf){
   const [,id,cond]=singleIf;const isNew=!declared.has(id);
   let a:string|null=null,b:string|null=null;let j=li+1;
   while(j<lines.length&&(!lines[j].trim()||/^\s/.test(lines[j]))){const t=lines[j].trim();if(t){if(a==null)a=t;else{errors.push({line:j+1,message:"Only single-line if expressions are supported."});break;}}j++;}
   if(j<lines.length&&/^else\b/.test(lines[j].trim())){const rest=lines[j].trim().slice(4).trim();j++;if(rest)b=rest;else{while(j<lines.length&&(!lines[j].trim()||/^\s/.test(lines[j]))){const t=lines[j].trim();if(t){if(b==null)b=t;else{errors.push({line:j+1,message:"Only single-line else expressions are supported."});break;}}j++;}}}
   if(a==null){errors.push({line:li+1,message:"Expected an indented expression after 'if'."});li=j-1;continue;}
   const av=resolve(a,li+1),bv=b==null?"null":resolve(b,li+1);
   decls.push((isNew?"let ":"")+id+" = ta.ternary("+resolve(cond,li+1)+","+av+","+bv+");");declared.add(id);li=j-1;continue;
  }
  const assignment=s.match(/^(var\s+)?(?:(?:float|int|bool|string|color)(?:\[\])?\s+)?([A-Za-z_]\w*|\[[^\]]+\])\s*=\s*(.+)$/);
  if(assignment){const [,varKw,id,rhs]=assignment;const tuple=id.startsWith("[");
   if(tuple){const ids=id.slice(1,-1).split(",").map(x=>x.trim());const call=rhs.match(/^(?:ta\.)?(macd|bb)\s*\((.*)\)$/);
    if(!call){errors.push({line:li+1,message:"Tuple assignment is supported only for ta.macd and ta.bb."});continue;}
    const args=argParts(call[2]).map(x=>resolve(x,li+1)).join(",");
    if(call[1]==="macd")decls.push("const __macd_"+li+"=ta.macd("+args+"); let "+ids[0]+"=__macd_"+li+".macd; let "+ids[1]+"=__macd_"+li+".signal; let "+ids[2]+"=__macd_"+li+".hist;");
    else decls.push("const __bb_"+li+"=ta.bb("+args+"); let "+ids[0]+"=__bb_"+li+".basis; let "+ids[1]+"=__bb_"+li+".upper; let "+ids[2]+"=__bb_"+li+".lower;");
    ids.forEach(x=>declared.add(x));continue;}
   if(declared.has(id)){errors.push({line:li+1,message:"'"+id+"' is already declared; use := to reassign."});continue;}
   const value=resolve(rhs,li+1);declared.add(id);
   decls.push("let "+id+" = "+value+";");continue;}
  const call=s.match(/^(plot|plotshape|plotchar|hline|barcolor|bgcolor|fill)\s*\((.*)\)\s*$/);
  if(call){const fn=call[1],a=argParts(call[2]);const get=(key:string,i:number,d?:string)=>named(a,key,i,d);
   if(fn==="plot"){const src=get("series",0,"close")!,title=(get("title",1,'"Plot"')??'"Plot"').replace(/^["']|["']$/g,""),color=expression(get("color",2,"color.blue")??"color.blue",li+1),style=get("style",4,"plot.style_line");const variable=`__plot_${outs.lines.length+outs.histograms.length}`;const hist=/histogram|columns/.test(style??"");decls.push(`const ${variable} = ${resolve(src,li+1)};`);if(hist)outs.histograms.push({name:title,color,variable});else outs.lines.push({name:title,color,variable,step:/stepline/.test(style??""),points:/circles|cross/.test(style??"")});if(/stepline|circles|cross/.test(style??"")){}continue;}
   if(fn==="hline"){const price=Number(get("price",0,"0"));if(!Number.isFinite(price)){errors.push({line:li+1,message:"hline price must be constant."});continue;}outs.hlines.push({price,color:expression(get("color",2,"color.gray")??"color.gray",li+1),title:get("title",1,'"')?.replace(/^["']|["']$/g,"")});continue;}
   if(fn==="barcolor"||fn==="bgcolor"){const key=fn==="barcolor"?"barColors":"bgColors";const next=resolve(get("color",0,"na")??"na",li+1);outs[key]=outs[key]?`ta.paint(${outs[key]},${next})`:next;continue;}
   if(fn==="plotshape"||fn==="plotchar"){const cond=resolve(get("series",0,"false")??"false",li+1),position=get("location",2,"location.abovebar"),shape=get("style",4,"shape.circle"),color=expression(get("color",3,"color.blue")??"color.blue",li+1),txt=get("text",5,"")??"";decls.push(`const __cond_${li}=${cond}; for(let i=0;i<n;i++) if(__cond_${li}[i]) markers.push({index:i,position:${JSON.stringify(position?.includes("below")?"belowBar":position?.includes("absolute")?"inBar":"aboveBar")},shape:${JSON.stringify(/triangleup|arrowup/.test(shape??"")?"arrowUp":/triangledown|arrowdown/.test(shape??"")?"arrowDown":/square|diamond|label/.test(shape??"")?"square":"circle")},color:${color},text:${JSON.stringify(txt.replace(/^["']|["']$/g,""))}});`);continue;}
   if(fn==="fill"){const x=get("plot1",0,"")??"",y=get("plot2",1,"")??"";outs.fills.push({a:x,b:y,color:expression(get("color",2,"color.blue")??"color.blue",li+1)});continue;}
  }
  if(/^\s*(?:if|else|for|while|switch)\b/.test(s)){errors.push({line:li+1,message:"Control-flow statement is outside the supported compiler subset."});continue;}
  if(/=>|request\.(?!security\b)|box\.|line\.|table\.|label\.|array\.|matrix\.|map\./.test(s))continue;
  errors.push({line:li+1,message:`Unsupported or unrecognised statement: ${s.slice(0,80)}`});
 }
 if(!hasHeader){overlay=true;warnings.push("No indicator header found; assuming overlay=true.");}
 if(unsupportedFeatures.length)warnings.push("Unsupported Pine features were detected; use Copy Prompt for Claude for a complete conversion.");
 if(errors.length||unsupportedFeatures.some(x=>x.feature!=="alerts"))return {ok:false,errors:[...errors,...unsupportedFeatures],warnings,unsupportedFeatures};
 const linesOut=outs.lines.map((x:any)=>`{name:${JSON.stringify(x.name)},color:${x.color},lineWidth:2,lineType:${JSON.stringify(x.step?"step":"simple")},pointsVisible:${x.points},values:${x.variable}}`);
 const histOut=outs.histograms.map((x:any)=>`{name:${JSON.stringify(x.name)},color:${x.color},values:${x.variable}.map(value=>({value}))}`);
 const hl=outs.hlines.map((x:any)=>`{price:${x.price},color:${x.color},title:${JSON.stringify(x.title)}}`);
 const fills=outs.fills.map((x:any)=>`{lineA:${JSON.stringify(x.a)},lineB:${JSON.stringify(x.b)},color:${x.color}}`);
 const code=`// Vectorised series evaluation; ta helpers return index-aligned arrays.\nconst n = candles.length;\nconst markers = [];
const __at = (s, i, k = 0) => { const j = i - Number(k); if (j < 0) return null; if (Array.isArray(s)) { const v = s[j]; return v === undefined ? null : v; } return k ? null : (s === undefined ? null : s); };
const seriesOf = (s, n) => Array.isArray(s) ? s.slice() : Array(n).fill(s === undefined ? null : s);\n${decls.join("\n")}\nreturn {lines:[${linesOut.join(",")}],histograms:[${histOut.join(",")}],hlines:[${hl.join(",")}],markers,${outs.barColors?`barColors:(Array.isArray(${outs.barColors})?${outs.barColors}:Array(n).fill(${outs.barColors})),`:""}${outs.bgColors?`bgColors:(Array.isArray(${outs.bgColors})?${outs.bgColors}:Array(n).fill(${outs.bgColors})),`:""}fills:[${fills.join(",")}]};`;
 return {ok:true,name,overlay,inputs,code,warnings,unsupportedFeatures};
}
