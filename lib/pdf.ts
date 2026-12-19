// A very small PDF writer: text in Helvetica, lines, boxes and shapes, in points from the top left
// of an A4 page. Enough for a report made on the phone, without a library or a server. Pure.

export const A4 = { w: 595.28, h: 841.89 };
export type Point = [number, number];

// Helvetica's widths (thousandths of the size), characters 32 to 126.
const W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
  667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
// What the standard fonts have beyond Latin-1 (Windows-1252).
const CP1252: Record<string, number> = { '€': 0x80, '…': 0x85, 'Œ': 0x8c, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, 'œ': 0x9c, '\u202f': 0xa0, '\u2009': 0xa0 };

/** One byte a character; a letter the font lacks loses its accent, anything else becomes "?". */
export function encode(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0)!;
    if (code < 32) out += ' ';
    else if (code < 127 || (code >= 160 && code < 256)) out += ch;
    else if (CP1252[ch]) out += String.fromCharCode(CP1252[ch]);
    else {
      const base = ch.normalize('NFD')[0];
      out += base.charCodeAt(0) >= 32 && base.charCodeAt(0) < 127 ? base : '?';
    }
  }
  return out;
}

/** The width of a line of text, in points (bold is counted a little wider). */
export function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    const code = (ch.normalize('NFD')[0] ?? ' ').charCodeAt(0);
    w += W[code - 32] ?? 556;
  }
  return (w * size * (bold ? 1.06 : 1)) / 1000;
}

/** Cuts a text into lines no wider than `max`. */
export function wrap(text: string, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/ +/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const f = (n: number) => String(Math.round(n * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map((i) => f(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
const str = (text: string) => `(${encode(text).replace(/[\\()]/g, '\\$&')})`;

export class Pdf {
  private pages: string[][] = [];
  constructor(private title: string) {}

  /** The page being drawn. */
  private ops: string[] = [];

  page() {
    this.ops = [];
    this.pages.push(this.ops);
  }
  /** Draws on every page once they are all made: a footer with "2 / 3". */
  eachPage(draw: (n: number, of: number) => void) {
    this.pages.forEach((ops, i) => {
      this.ops = ops;
      draw(i + 1, this.pages.length);
    });
  }

  /** `y` is the text's baseline. */
  text(x: number, y: number, text: string, o: { size?: number; bold?: boolean; color?: string; align?: 'left' | 'center' | 'right' } = {}) {
    const { size = 10, bold = false, color = '#1a1d2e', align = 'left' } = o;
    const left = align === 'left' ? x : x - textWidth(text, size, bold) / (align === 'center' ? 2 : 1);
    this.ops.push(`BT ${rgb(color)} rg /${bold ? 'B' : 'R'} ${f(size)} Tf ${f(left)} ${f(A4.h - y)} Td ${str(text)} Tj ET`);
  }
  private path(points: Point[]) {
    return points.map(([x, y], i) => `${f(x)} ${f(A4.h - y)} ${i ? 'l' : 'm'}`).join(' ');
  }
  line(points: Point[], color: string, width = 1, dash?: number) {
    if (points.length < 2) return;
    this.ops.push(`q ${rgb(color)} RG ${f(width)} w 1 J 1 j ${dash ? `[${dash} ${dash * 1.6}] 0 d ` : ''}${this.path(points)} S Q`);
  }
  fill(points: Point[], color: string) {
    if (points.length < 3) return;
    this.ops.push(`${rgb(color)} rg ${this.path(points)} h f`);
  }
  box(x: number, y: number, w: number, h: number, color: string) {
    if (w > 0 && h > 0) this.ops.push(`${rgb(color)} rg ${f(x)} ${f(A4.h - y - h)} ${f(w)} ${f(h)} re f`);
  }

  bytes(): Uint8Array<ArrayBuffer> {
    const n = this.pages.length;
    const pageId = (i: number) => 6 + i * 2;
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Count ${n} /Kids [${this.pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title ${str(this.title)} /Producer (remeed) >>`,
      ...this.pages.flatMap((ops, i) => {
        const body = ops.join('\n');
        return [
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${pageId(i) + 1} 0 R >>`,
          `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
        ];
      }),
    ];
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const at = objects.map((o, i) => {
      const pos = out.length;
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
      return pos;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Uint8Array.from(out, (c) => c.charCodeAt(0));
  }
}
