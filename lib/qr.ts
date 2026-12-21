import qrcode from 'qrcode-generator';

/** A QR code as rows of dark (true) and light squares, without its margin; null when the text is too long to stay readable. */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  // Beyond this the squares get too small for a phone held at arm's length.
  if (bytes.length > 1200) return null;
  const qr = qrcode(0, bytes.length > 600 ? 'L' : 'M');
  // The library writes one byte a character: each UTF-8 byte is given as one.
  qr.addData(Array.from(bytes, (b) => String.fromCharCode(b)).join(''), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
