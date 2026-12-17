import { describe, expect, it, vi } from 'vitest';
import { inviteError, shareOrCopy } from './shareLink';

const payload = { title: 'remeed', text: 'Eve vous invite', url: 'https://x.test/remeed/join?code=abc' };

describe('shareOrCopy', () => {
  it('opens the share sheet with title, text and the join link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareOrCopy(payload, { share })).toBe('shared');
    expect(share).toHaveBeenCalledWith(payload);
  });
  it('treats closing the share sheet as nothing to report, without copying', async () => {
    const writeText = vi.fn();
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(await shareOrCopy(payload, { share, clipboard: { writeText } })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });
  it('copies the link when sharing is missing or fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await shareOrCopy(payload, { clipboard: { writeText } })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(payload.url);
    const broken = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    expect(await shareOrCopy(payload, { share: broken, clipboard: { writeText } })).toBe('copied');
  });
  it('fails quietly with nothing to use', async () => {
    expect(await shareOrCopy(payload, {})).toBe('failed');
    expect(await shareOrCopy(payload, undefined)).toBe('failed');
  });
});

describe('inviteError', () => {
  it('maps the function codes', () => {
    expect(inviteError('too_many')).toBe('too_many');
    expect(inviteError('unauthorized')).toBe('unauthorized');
    expect(inviteError('server')).toBe('other');
  });
});
