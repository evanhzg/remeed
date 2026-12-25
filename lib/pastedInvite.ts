// What someone pastes after "I was invited": the link, the whole message around it, or the code alone.
import { isInviteCode } from './circle';

export function pastedInvite(text: string): string | null {
  const code = /\/join\/?\?code=([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? text.trim();
  return isInviteCode(code) ? code : null;
}
