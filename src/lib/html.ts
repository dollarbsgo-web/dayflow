const OK = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'H3', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'BLOCKQUOTE']);
/** Keeps only plain formatting tags, with no attributes, so a note or a restored file can't carry scripts. */
export function cleanHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (n: Node): Node[] => {
    if (n.nodeType === 3) return [document.createTextNode(n.textContent ?? '')];
    if (n.nodeType !== 1) return [];
    const el = n as Element, kids = [...el.childNodes];
    if (['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'SVG', 'MATH'].includes(el.tagName.toUpperCase())) return [];
    const inner = kids.flatMap(walk);
    if (!OK.has(el.tagName)) return inner;
    const out = document.createElement(el.tagName);
    out.append(...inner);
    return [out];
  };
  const box = document.createElement('div');
  box.append(...[...doc.body.childNodes].flatMap(walk));
  return box.innerHTML;
}
export const htmlText = (html: string) =>
  (new DOMParser().parseFromString(html.replace(/<(\/p|\/div|\/li|\/h3|br)[^>]*>/gi, ' $&'), 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim();
