import { describe, expect, it } from 'vitest';
import { crisisLines } from './careText';
import { countryOf } from './crisis';

const tels = (zone: string | undefined) => crisisLines(countryOf(zone)).map((l) => l.tel);

describe('crisis lines follow the country, not the language (B8-09)', () => {
  it('gives 3114, 15 and 112 in France and when the country is unknown', () => {
    for (const zone of ['Europe/Paris', 'Indian/Reunion', 'UTC', 'Etc/GMT+2', undefined, '']) expect(tels(zone)).toEqual(['3114', '15', '112']);
  });
  it('gives each known country its own', () => {
    expect(tels('America/New_York')).toEqual(['988', '911']);
    expect(tels('America/Toronto')).toEqual(['988', '911']);
    expect(tels('Europe/London')).toEqual(['116123', '999']);
    expect(tels('Europe/Dublin')).toEqual(['116123', '112']);
    expect(tels('Europe/Berlin')).toEqual(['112']);
    expect(tels('America/Mexico_City')).toEqual(['112']);
  });
});
