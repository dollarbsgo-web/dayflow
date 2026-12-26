import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
/** Every English string passed to t() or k() in the source. */
export function keys(root = 'src'): string[] {
  const out = new Set<string>();
  for (const f of walk(root)) for (const m of readFileSync(f, 'utf8').matchAll(/\b[tk]\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) out.add((m[1] ?? m[2]).replace(/\\(.)/g, '$1'));
  return [...out].sort();
}
