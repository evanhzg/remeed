import type { Nav } from './shareLink';

// Three things a browser does in one call and a phone in another (lib/device.native.ts).

/** A yes or no question, in the browser's own box. */
export const ask = async (question: string): Promise<boolean> => window.confirm(question);

/** Puts text on the clipboard. Called straight from a tap: iPhone refuses it after an await. False: it couldn't. */
export const copyText = (text: string): Promise<boolean> => (navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false));

/** Starts the app again, so that everything is read anew from storage. */
export const restart = () => window.location.reload();

/** What sends a link to another app or copies it (lib/shareLink.ts). */
export const shareNav = typeof navigator === 'undefined' ? undefined : (navigator as Nav);
