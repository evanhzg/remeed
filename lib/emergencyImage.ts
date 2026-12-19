// The card as a lock screen picture. Web only: drawn on a canvas, on the device.
import type { Line } from './emergency';
import { tem } from './emergencyText';

const W = 1170;
const H = 2532;
const M = 90;

/** The top third is left to the clock and the bottom to the phone's buttons. */
export async function emergencyImage(title: string, lines: Line[], qr: boolean[][] | null): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0b0e1c';
  g.fillRect(0, 0, W, H);
  const face = 'system-ui, -apple-system, Roboto, sans-serif';
  const width = W - 2 * M;
  /** Whole text on as many lines as it takes: on this card, a word cut off could be an allergy. */
  const wrapped = (text: string) =>
    text.split('\n').flatMap((part) => {
      const out: string[] = [];
      let line = '';
      for (const word of part.trim().split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (g.measureText(next).width <= width) {
          line = next;
          continue;
        }
        if (line) out.push(line);
        line = word;
        // A single word wider than the picture goes on over the next line.
        while (g.measureText(line).width > width) {
          let n = line.length - 1;
          while (n > 1 && g.measureText(line.slice(0, n)).width > width) n--;
          out.push(line.slice(0, n));
          line = line.slice(n);
        }
      }
      return line ? [...out, line] : out;
    });
  type Row = { text: string; font: string; color: string; height: number; gap: number };
  const rowsAt = (k: number): Row[] => {
    const rows: Row[] = [];
    const add = (text: string, weight: number, px: number, color: string, after = 0) => {
      g.font = `${weight} ${Math.round(px * k)}px ${face}`;
      const { font } = g;
      const list = wrapped(text);
      list.forEach((t, n) => rows.push({ text: t, font, color, height: px * k * 1.2, gap: n === list.length - 1 ? after * k : 0 }));
    };
    add(tem.heading, 700, 44, '#ff8a80');
    if (title) add(title, 700, 66, '#ffffff', 12);
    for (const l of lines) {
      add(l.label, 500, 30, '#b9bfd6');
      add(l.value, 600, 42, '#ffffff', 14);
    }
    return rows;
  };
  const top = 850;
  const bottom = qr ? 1650 : 2200;
  const tall = (rows: Row[]) => rows.reduce((n, r) => n + r.height + r.gap, 0);
  let rows = rowsAt(1);
  for (const k of [0.9, 0.8, 0.7, 0.62]) if (tall(rows) > bottom - top) rows = rowsAt(k);
  if (tall(rows) > bottom - top) {
    // Still too long: never cut in silence.
    const more: Row = { text: qr ? tem.moreQr : tem.more, font: `700 32px ${face}`, color: '#ff8a80', height: 44, gap: 0 };
    while (tall(rows) + more.height > bottom - top) rows.pop();
    rows.push(more);
  }
  let y = top;
  for (const r of rows) {
    y += r.height;
    g.font = r.font;
    g.fillStyle = r.color;
    g.fillText(r.text, M, y - r.height * 0.2);
    y += r.gap;
  }
  if (qr) {
    const px = Math.floor(540 / (qr.length + 8));
    const side = px * (qr.length + 8);
    const x = (W - side) / 2;
    const from = 1690;
    g.fillStyle = '#ffffff';
    g.fillRect(x, from, side, side);
    g.fillStyle = '#000000';
    qr.forEach((row, r) => row.forEach((dark, c) => dark && g.fillRect(x + (c + 4) * px, from + (r + 4) * px, px, px)));
  }
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('no image');
  return new File([blob], `${tem.file}.png`, { type: 'image/png' });
}
