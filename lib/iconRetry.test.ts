import { afterEach, describe, expect, it, vi } from 'vitest';
import { RETRY_AFTER_MS, retryFailedFont } from './iconRetry';

describe('a failed icon font', () => {
  afterEach(() => void vi.useRealTimers());

  it('is asked for again after a while and when the network returns, only if it failed', async () => {
    vi.useFakeTimers();
    let online = () => {};
    let broken = false;
    const reload = vi.fn(async () => {});
    retryFailedFont({ addEventListener: (_: string, f: unknown) => void (online = f as () => void) }, async () => (broken ? Promise.reject(new Error('NetworkError')) : []), reload);
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS);
    expect(reload).not.toHaveBeenCalled();
    broken = true;
    online();
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
