import Decimal from 'decimal.js';

/** Safe formula evaluator: + - * / ( ), parameter keys, min/max/round. Never uses eval. */
export class FormulaError extends Error {
  constructor(public code: 'syntax' | 'unknown_ref' | 'div_zero' | 'too_long') { super(code); }
}

export function evaluateFormula(src: string, vars: Readonly<Record<string, string>>): Decimal {
  if (src.length > 500) throw new FormulaError('too_long');
  const tokens = src.match(/\d+(?:\.\d+)?|[a-z_][a-z0-9_]*|\S/g) ?? [];
  let i = 0;
  const fail = (): never => { throw new FormulaError('syntax'); };
  const take = (t: string) => { if (tokens[i++] !== t) fail(); };
  const sum = (): Decimal => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v.plus(product()) : v.minus(product());
    return v;
  };
  const product = (): Decimal => {
    let v = unary();
    while (tokens[i] === '*' || tokens[i] === '/') {
      const op = tokens[i++];
      const r = unary();
      if (op === '/' && r.isZero()) throw new FormulaError('div_zero');
      v = op === '*' ? v.times(r) : v.div(r);
    }
    return v;
  };
  const unary = (): Decimal => (tokens[i] === '-' ? (i++, unary().neg()) : atom());
  const atom = (): Decimal => {
    const t = tokens[i++] ?? fail();
    if (t === '(') { const v = sum(); take(')'); return v; }
    if (/^\d/.test(t)) return new Decimal(t);
    if (!/^[a-z_]/.test(t)) return fail();
    if (tokens[i] === '(') {
      i++;
      const args = [sum()];
      while (tokens[i] === ',') { i++; args.push(sum()); }
      take(')');
      const [a, b] = args;
      if (t === 'min') return Decimal.min(...args);
      if (t === 'max') return Decimal.max(...args);
      if (t === 'round' && a && args.length <= 2) {
        const places = b?.toNumber() ?? 0;
        return Number.isInteger(places) && places >= 0 && places <= 6 ? a.toDecimalPlaces(places, Decimal.ROUND_HALF_UP) : fail();
      }
      return fail();
    }
    const raw = Object.hasOwn(vars, t) ? vars[t] : undefined;
    if (raw === undefined || raw.trim() === '') throw new FormulaError('unknown_ref');
    return new Decimal(raw);
  };
  const result = sum();
  return i === tokens.length ? result : fail();
}
