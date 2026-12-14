import { describe, expect, it } from 'vitest';
import { backupFileName, makeBackup, needsBackup, parseBackup } from './backup-format';

const now = new Date(2026, 0, 5, 12);

describe('backup', () => {
  it('round-trips every key and skips missing values', () => {
    const b = makeBackup([['remeed-v1', '{"state":{}}'], ['remeed-theme', 'dark'], ['remeed-x', null]], now);
    expect(parseBackup(JSON.stringify(b))?.keys).toEqual({ 'remeed-v1': '{"state":{}}', 'remeed-theme': 'dark' });
  });

  it('rejects foreign, corrupt or empty files', () => {
    const wrap = (keys: unknown) => JSON.stringify({ app: 'remeed', version: 1, keys });
    expect(parseBackup('nope')).toBeNull();
    expect(parseBackup('{"keys":{}}')).toBeNull();
    expect(parseBackup(wrap({}))).toBeNull();
    expect(parseBackup(wrap({ 'other-app': '1' }))).toBeNull();
    expect(parseBackup(wrap({ 'remeed-v1': '{"state":' }))).toBeNull();
    expect(parseBackup(wrap({ 'remeed-v1': 3 }))).toBeNull();
  });

  it('names the file by local date and nudges after 7 days', () => {
    expect(backupFileName(now)).toBe('remeed-backup-2026-01-05.json');
    expect(needsBackup(null, now.getTime())).toBe(true);
    expect(needsBackup(now.toISOString(), now.getTime() + 6 * 86_400_000)).toBe(false);
    expect(needsBackup(now.toISOString(), now.getTime() + 8 * 86_400_000)).toBe(true);
  });
});
