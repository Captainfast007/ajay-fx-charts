type Tok = { t: "num" | "str" | "id" | "op" | "p"; v: string; pos: number };

const SOURCE_NAMES = new Set(["open", "high", "low", "close", "volume", "hl2", "hlc3", "ohlc4", "hlcc4"]);
const TA_FUNCS = new Set(["sma", "ema", "rma", "wma", "rsi", "atr", "stdev", "highest", "lowest", "crossover", "crossunder", "change", "pivothigh", "pivotlow", "macd", "bb", "stoch", "vwap", "tr", "cci", "vwma", "sum", "cum", "variance", "rising", "falling", "barssince", "valuewhen", "cross", "linreg"]);
const PLAIN_FUNCS = new Set(["nz", "na", "fixnan"]);
const MATH_FUNCS = new Set(["abs", "max", "min", "round", "floor", "ceil", "sqrt", "pow", "log"]);
const CMP = [">", "<", ">=", "<=", "==", "!="];
const BIN: Record<string, string> = { "+": "add", "-": "sub", "*": "mul", "/": "div", ">": "gt", "<": "lt", ">=": "ge", "<=": "le", "==": "eq", "!=": "neq" };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(src.slice(i))!;
      out.push({ t: "num", v: m[0], pos: i }); i += m[0].length; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      if (j >= src.length) throw new Error("Unterminated string.");
      out.push({ t: "str", v: JSON.stringify(src.slice(i + 1, j).replace(/\\(.)/g, "$1")), pos: i }); i = j + 1; continue;
    }
    if (c === "#") {
      const m = /^#[0-9a-fA-F]{3,8}/.exec(src.slice(i));
      if (!m) throw new Error("Bad colour literal.");
      out.push({ t: "str", v: JSON.stringify(m[0]), pos: i }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*/.exec(src.slice(i))!;
      out.push({ t: "id", v: m[0], pos: i }); i += m[0].length; continue;
    }
    const two = src.slice(i, i + 2);
    if ([">=", "<=", "==", "!=", ":="].includes(two)) { out.push({ t: "op", v: two, pos: i }); i += 2; continue; }
    if ("+-*/%<>?:".includes(c)) { out.push({ t: "op", v: c, pos: i }); i++; continue; }
    if (c === "=") { out.push({ t: "op", v: "==", pos: i }); i++; continue; }
    if ("()[],".includes(c)) { out.push({ t: "p", v: c, pos: i }); i++; continue; }
    throw new Error("Unexpected character '" + c + "'.");
  }
  return out;
}

export type ExprContext = {
  /** Input keys whose value is a price source name. */
  sourceInputs: Set<string>;
  /** Called with every plain identifier referenced (for undeclared checks). */
  onIdentifier?: (name: string) => void;
};

/** Translate a Pine expression into JS that works on index-aligned arrays. */
export function translateExpression(src: string, ctx: ExprContext): string {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const isP = (v: string) => peek()?.t === "p" && peek()!.v === v;
  const isWord = (v: string) => peek()?.t === "id" && peek()!.v === v;
  const expectP = (v: string) => { if (!isP(v)) throw new Error("Expected '" + v + "'."); p++; };

  function parseTernary(): string {
    const cond = parseOr();
    if (isOp("?")) {
      p++;
      const a = parseTernary();
      if (!isOp(":")) throw new Error("Expected ':' in conditional expression.");
      p++;
      const b = parseTernary();
      return "ta.ternary(" + cond + "," + a + "," + b + ")";
    }
    return cond;
  }
  function parseOr(): string {
    let left = parseAnd();
    while (isWord("or")) { p++; left = "ta.or(" + left + "," + parseAnd() + ")"; }
    return left;
  }
  function parseAnd(): string {
    let left = parseNot();
    while (isWord("and")) { p++; left = "ta.and(" + left + "," + parseNot() + ")"; }
    return left;
  }
  function parseNot(): string {
    if (isWord("not")) { p++; return "ta.not(" + parseNot() + ")"; }
    return parseCmp();
  }
  function parseCmp(): string {
    let left = parseAdd();
    while (peek()?.t === "op" && CMP.includes(peek()!.v)) {
      const op = next().v;
      left = "ta." + BIN[op] + "(" + left + "," + parseAdd() + ")";
    }
    return left;
  }
  function parseAdd(): string {
    let left = parseMul();
    while (peek()?.t === "op" && (peek()!.v === "+" || peek()!.v === "-")) {
      const op = next().v;
      left = "ta." + BIN[op] + "(" + left + "," + parseMul() + ")";
    }
    return left;
  }
  function parseMul(): string {
    let left = parseUnary();
    while (peek()?.t === "op" && ["*", "/", "%"].includes(peek()!.v)) {
      const op = next().v;
      const right = parseUnary();
      left = op === "%" ? "ta.op(" + left + "," + right + ',"%")' : "ta." + BIN[op] + "(" + left + "," + right + ")";
    }
    return left;
  }
  function parseUnary(): string {
    if (isOp("-")) { p++; return "ta.neg(" + parseUnary() + ")"; }
    if (isOp("+")) { p++; return parseUnary(); }
    return parsePostfix();
  }
  function parsePostfix(): string {
    let v = parsePrimary();
    while (isP("[")) {
      p++;
      const idx = parseTernary();
      expectP("]");
      v = "ta.ref(" + v + "," + idx + ")";
    }
    return v;
  }
  function parseArgs(): string[] {
    expectP("(");
    const args: string[] = [];
    if (!isP(")")) {
      for (;;) {
        // named argument "name=value": skip the name
        if (peek()?.t === "id" && toks[p + 1]?.t === "op" && toks[p + 1]!.v === "==" && src[toks[p + 1]!.pos] === "=") p += 2;
        args.push(parseTernary());
        if (isP(",")) { p++; continue; }
        break;
      }
    }
    expectP(")");
    return args;
  }
  function parsePrimary(): string {
    const tok = next();
    if (!tok) throw new Error("Unexpected end of expression.");
    if (tok.t === "num" || tok.t === "str") return tok.v;
    if (tok.t === "p" && tok.v === "(") { const v = parseTernary(); expectP(")"); return v; }
    if (tok.t !== "id") throw new Error("Unexpected '" + tok.v + "'.");
    const name = tok.v;
    if (isP("(")) {
      const args = parseArgs();
      const list = args.join(",");
      if (name === "request.security") return translateDailySecurity(args);
      if (name.startsWith("ta.")) return "ta." + name.slice(3) + "(" + list + ")";
      if (name.startsWith("math.")) {
        const fn = name.slice(5);
        if (!MATH_FUNCS.has(fn)) throw new Error("Unsupported function '" + name + "'.");
        return "ta.math." + fn + "(" + list + ")";
      }
      if (name === "color.new" || name === "color.rgb") return "ta." + name + "(" + list + ")";
      if (TA_FUNCS.has(name)) return "ta." + name + "(" + list + ")";
      if (PLAIN_FUNCS.has(name)) return "ta." + name + "(" + list + ")";
      throw new Error("Unsupported function '" + name + "'.");
    }
    if (name === "true" || name === "false") return name;
    if (name === "na") return "null";
    if (name === "syminfo.tickerid" || name === "syminfo.ticker") return '"ticker"';
    if (SOURCE_NAMES.has(name)) return "ta." + name + "(candles)";
    if (name === "bar_index") return "ta.barIndex(candles)";
    if (name === "time") return "ta.time(candles)";
    if (name === "ta.tr") return "ta.tr(candles)";
    if (name.startsWith("color.")) return "ta." + name;
    if (name.includes(".")) throw new Error("Unsupported identifier '" + name + "'.");
    ctx.onIdentifier?.(name);
    if (ctx.sourceInputs.has(name)) return 'ta.source(candles, inputs.' + name + ' ?? "close")';
    return name;
  }

  const result = parseTernary();
  if (p < toks.length) throw new Error("Unexpected '" + toks[p].v + "'.");
  return result;
}

const DAILY_TF = new Set(['"D"', '"1D"', '"D1"', '"d"', '"1d"']);

/** Last completed daily ATR only. Other request.security forms stay unsupported. */
function translateDailySecurity(args: string[]): string {
  if (args.length < 3) throw new Error("request.security needs symbol, timeframe, and expression.");
  if (!DAILY_TF.has(args[1])) throw new Error('request.security currently supports only the daily timeframe ("D").');
  const expr = args[2].replace(/\s+/g, "");
  const atr = /^(?:ta\.)?atr\((.+)\)$/.exec(expr) ?? /^ta\.ref\((?:ta\.)?atr\((.+)\),1\)$/.exec(expr);
  if (!atr) throw new Error("request.security currently supports daily ta.atr(...) or ta.atr(...)[1] only.");
  return "ta.dailyAtrCompleted(candles," + atr[1] + ")";
}
