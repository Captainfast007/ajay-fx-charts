export const CLAUDE_PINE_PROMPT = `Convert the Pine Script v5 indicator I provide into a JavaScript compute(candles, inputs, ta) function body for my custom indicator engine.

Return only JavaScript code. The code receives candles oldest-first (time in Unix seconds, open/high/low/close/volume) and inputs. Use the supplied ta helpers; do not access the DOM, network, browser globals, storage, timers, imports, or external packages. Return an index-aligned output object:
{ lines?: [{name,color,values}], histograms?: [{name,color,values}], hlines?: [{price,color,title}], markers?: [{index,position,shape,color,text}], barColors?: [], bgColors?: [], zones?: [], fills?: [] }.
Every series array must have exactly one value per candle; use null for unavailable values. Do not use lookahead. Explain unsupported Pine features before giving code, and preserve the indicator's intended calculations and inputs.

Pine source:
`;
export function makeClaudePrompt(source:string):string{return CLAUDE_PINE_PROMPT+source;}
