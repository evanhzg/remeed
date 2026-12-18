// Photos for chats: picked on the device, made small, re-drawn as a plain JPEG. Drawing it
// anew leaves out everything the file carried besides its pixels (place, time, device).

/** A JPEG as base64, without the "data:" prefix, and its size in pixels. */
export type Photo = { data: string; width: number; height: number };

/** Longest side, in pixels. */
export const PHOTO_SIDE = 1280;
/** Base64 length the database takes (about 500 kB). */
export const PHOTO_MAX = 700_000;

/** `w`×`h` brought within `side` on its longest edge, never enlarged. */
export function fitSize(w: number, h: number, side = PHOTO_SIDE): { width: number; height: number } {
  const s = Math.min(1, side / Math.max(w, h, 1));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** What the database takes: base64 of a JPEG, small enough. */
export const isPhotoData = (data: string) => data.length <= PHOTO_MAX && data.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(data);

export const photoUri = (p: Pick<Photo, 'data'>) => `data:image/jpeg;base64,${p.data}`;

/** Opens the device's picker (on a phone: the library or the camera). null when nothing is chosen. */
export function pickImage(): Promise<File | null> {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    const end = (f: File | null) => {
      input.remove();
      done(f);
    };
    input.addEventListener('change', () => end(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => end(null));
    document.body.appendChild(input);
    input.click();
  });
}

/** The picture, turned upright (browsers apply its orientation), at most PHOTO_SIDE, as a JPEG. */
export async function shrinkPhoto(file: Blob): Promise<Photo> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let side = PHOTO_SIDE;
    let quality = 0.8;
    for (let i = 0; i < 5; i++) {
      const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, side);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      // Transparent parts of a PNG would turn black.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
      if (isPhotoData(data)) return { data, width, height };
      side = Math.round(side * 0.75);
      quality = Math.max(0.5, quality - 0.1);
    }
    throw new Error('photo');
  } finally {
    URL.revokeObjectURL(url);
  }
}
