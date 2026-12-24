// One page of the look back as a picture, for the phone's share sheet. Web only:
// drawn on a canvas, on the device, in the look being used. It draws the three
// lines of a Picture (wrappedPages.ts) and the app's name, nothing else.
import { font, type Palette } from '@/constants/theme';
import { saveFile } from './backup';
import type { Picture } from './wrappedPages';

const W = 1080;
const H = 1350;
const M = 96;

export async function wrappedImage(p: Picture, c: Palette, name: string): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = c.bg;
  g.fillRect(0, 0, W, H);
  // The two soft colour fields of every screen.
  for (const [x, y, color] of [[W, 0, c.glowA], [0, H, c.glowB]] as const) {
    const glow = g.createRadialGradient(x, y, 0, x, y, W * 0.9);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'transparent');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
  g.textAlign = 'center';
  // `font.*` may carry its own fallbacks: only the first name is quoted here.
  const face = (family: string) => `"${family.split(',')[0]}", system-ui, -apple-system, Roboto, sans-serif`;
  const width = W - 2 * M;
  /** Draws on as many lines as it takes and answers where the next one starts. */
  const write = (text: string, y: number, px: number, family: string, color: string) => {
    g.font = `${px}px ${face(family)}`;
    g.fillStyle = color;
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) {
        g.fillText(line, W / 2, y);
        y += px * 1.3;
        line = word;
      } else line = next;
    }
    g.fillText(line, W / 2, y);
    return y + px * 1.3;
  };
  write(p.eyebrow, 240, 44, font.textMedium, c.muted);
  let px = 420;
  g.font = `${px}px ${face(font.monoMedium)}`;
  while (px > 120 && g.measureText(p.big).width > width) g.font = `${(px -= 20)}px ${face(font.monoMedium)}`;
  g.fillStyle = c.accentText;
  g.fillText(p.big, W / 2, 700);
  write(p.label, 860, 68, font.displayHeavy, c.ink);
  write('remeed', H - M, 44, font.display, c.muted);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('no image');
  return new File([blob], `${name}.png`, { type: 'image/png' });
}

/** The share sheet where there is one; elsewhere the picture is saved. Closing the sheet is not a failure. */
export async function sharePicture(file: File) {
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else await saveFile(file);
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
}
