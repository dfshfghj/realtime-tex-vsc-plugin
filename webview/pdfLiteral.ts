import type { DisplayList, Item } from '../src/protocol';

const arity = {
  q: 0, Q: 0, cm: 6,
  w: 1, J: 1, j: 1, M: 1, d: 1,
  g: 1, G: 1, rg: 3, RG: 3, k: 4, K: 4,
  m: 2, l: 2, c: 6, y: 4, re: 4, h: 0,
  S: 0, s: 0, f: 0, F: 0, 'f*': 0, B: 0, 'B*': 0, b: 0, 'b*': 0, n: 0, W: 0, 'W*': 0,
} as const;

type Command = { op: keyof typeof arity; args: number[]; dash?: number[] };
type Literal = { x: number; y: number; commands: Command[] };
const parsed = new WeakMap<Item, Literal | null>();

/** Parse the origin-mode vector operators emitted by PGF. Resource references and
 * arbitrary PDF syntax require the full PDF renderer. */
export function pdfLiteral(item: Item): Literal | null {
  if (parsed.has(item)) return parsed.get(item)!;
  const literal = parse(item);
  parsed.set(item, literal);
  return literal;
}

function parse([, mode, text, x, y]: Item): Literal | null {
  if (mode !== 0 || typeof text !== 'string' || typeof x !== 'number' || !Number.isFinite(x)
      || typeof y !== 'number' || !Number.isFinite(y)) return null;
  const commands: Command[] = [];
  let args: number[] = [];
  let dash: number[] | undefined;
  let inDash = false;
  const tokens = text.replace(/%[^\r\n]*/g, ' ').match(/[^\s\[\]]+|\[|\]/g) ?? [];
  for (const t of tokens) {
    if (t === '[' && !inDash && !dash && args.length === 0) {
      dash = [];
      inDash = true;
    } else if (t === ']' && inDash) {
      inDash = false;
    } else if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(t) && Number.isFinite(Number(t))) {
      (inDash ? dash! : args).push(Number(t));
    } else if (!inDash && Object.prototype.hasOwnProperty.call(arity, t)) {
      const op = t as Command['op'];
      if (args.length !== arity[op] || (op === 'd') !== !!dash || dash?.some((v) => v < 0)
          || (op === 'w' && args[0] < 0) || (op === 'M' && args[0] < 1)
          || ((op === 'j' || op === 'J') && ![0, 1, 2].includes(args[0]))) return null;
      commands.push({ op, args, dash });
      args = [];
      dash = undefined;
    } else return null;
  }
  return !args.length && !dash ? { x, y, commands } : null;
}

export function needsPdfForDrawing(dl: DisplayList): boolean {
  let depth = 0;
  for (const items of [dl.other ?? [], ...dl.lines.map((row) => row.items)]) {
    for (const item of items) {
      if (item[0] === 'u' && item[1] === 'pdf_form') return true;
      if (item[0] !== 'l') continue;
      const literal = pdfLiteral(item);
      if (!literal) return true;
      for (const { op } of literal.commands) {
        if (op === 'q') depth++;
        if (op === 'Q' && --depth < 0) return true;
      }
    }
  }
  return depth !== 0;
}
