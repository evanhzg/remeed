// Sending a link out of the app: the phone's share sheet when there is one,
// otherwise the clipboard. Pure with respect to the navigator it is given.

export type SharePayload = { title: string; text: string; url: string };
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

type Nav = {
  share?: (data: SharePayload) => Promise<void>;
  clipboard?: { writeText: (text: string) => Promise<void> };
};

export async function shareOrCopy(payload: SharePayload, nav: Nav | undefined = typeof navigator === 'undefined' ? undefined : (navigator as Nav)): Promise<ShareResult> {
  if (nav?.share) {
    try {
      await nav.share(payload);
      return 'shared';
    } catch (e) {
      // Closing the share sheet is not an error.
      if ((e as { name?: string })?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await nav?.clipboard?.writeText(payload.url);
    return nav?.clipboard ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}

/** The codes of the circle function's errors that an invitation can meet. */
export type InviteError = 'unauthorized' | 'too_many' | 'form' | 'other';
export const inviteError = (code: string): InviteError => (code === 'unauthorized' || code === 'too_many' || code === 'form' ? code : 'other');
