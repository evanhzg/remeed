import { describe, expect, it } from 'vitest';
import { cleanScopes, type Role, type Scope } from './circle';
import { cleanWords, LABEL_MAX, offeredPresets, offeredScopes, PRESET_IDS, presetOf, PRESETS, previewOf, RELATIONS, suggestedPreset } from './circlePresets';

describe('presets', () => {
  it('only fill a role and scopes the database already knows', () => {
    for (const id of PRESET_IDS) {
      const p = PRESETS[id];
      expect(['viewer', 'editor']).toContain(p.role);
      expect(cleanScopes(p.scopes)).toEqual(p.scopes);
    }
    expect(PRESETS.daily).toEqual({ role: 'editor', scopes: ['reminders', 'stock', 'lists'] });
    expect(PRESETS.health).toEqual({ role: 'viewer', scopes: ['diabetes', 'reminders'] });
    expect(PRESETS.emergency).toEqual({ role: 'viewer', scopes: ['reminders'] });
  });

  it('are recognised only on an exact match, whatever the order of the scopes', () => {
    for (const id of PRESET_IDS) expect(presetOf({ role: PRESETS[id].role, scopes: [...PRESETS[id].scopes].reverse() })).toBe(id);
    const other: [Role, Scope[]][] = [
      ['viewer', ['reminders', 'stock', 'lists']],
      ['editor', ['reminders']],
      ['editor', ['diabetes', 'reminders']],
      ['viewer', ['diabetes', 'reminders', 'goals']],
      ['viewer', ['stock']],
      ['viewer', []],
    ];
    for (const [role, scopes] of other) expect(presetOf({ role, scopes })).toBe('custom');
  });

  it('keep "Santé" and the diabetes box for who has diabetes, or already shares it', () => {
    expect(offeredPresets(true)).toEqual(['daily', 'health', 'emergency']);
    expect(offeredPresets(false)).toEqual(['daily', 'emergency']);
    expect(offeredPresets(false, 'health')).toEqual(['daily', 'health', 'emergency']);
    expect(offeredScopes(false)).not.toContain('diabetes');
    expect(offeredScopes(false, ['diabetes'])).toContain('diabetes');
    expect(offeredScopes(true)).toContain('diabetes');
  });

  it('say what will and will not be seen', () => {
    expect(previewOf('editor', ['reminders', 'diabetes'], true)).toEqual({ sees: ['diabetes', 'reminders'], hides: ['stock', 'lists', 'goals'], changes: ['reminders'] });
    expect(previewOf('viewer', ['reminders'], false)).toEqual({ sees: ['reminders'], hides: ['stock', 'lists', 'goals'], changes: [] });
  });
});

describe('relations', () => {
  it('have no tutor: that one gives rights', () => {
    expect(RELATIONS).not.toContain('tutor' as never);
  });

  it('take a word of one’s own with "other", and only with it', () => {
    expect(cleanWords({ relation: 'other', label: '  Voisine  ', nickname: ' Lou ' })).toEqual({ relation: 'other', label: 'Voisine', nickname: 'Lou' });
    expect(cleanWords({ relation: 'other', label: '   ' })).toEqual({ relation: null, label: null, nickname: null });
    expect(cleanWords({ relation: 'friend', label: 'Voisine' })).toEqual({ relation: 'friend', label: null, nickname: null });
    expect(cleanWords({ relation: 'tutor', nickname: '' })).toEqual({ relation: null, label: null, nickname: null });
    expect(cleanWords({ relation: 'other', label: '🌻'.repeat(40) }).label).toBe('🌻'.repeat(LABEL_MAX));
  });

  it('suggest a preset, "Santé" only with diabetes', () => {
    expect(suggestedPreset('partner', true)).toBe('daily');
    expect(suggestedPreset('friend', true)).toBe('emergency');
    expect(suggestedPreset('nurse', true)).toBe('health');
    expect(suggestedPreset('nurse', false)).toBe('daily');
    expect(suggestedPreset('other', true)).toBeNull();
    expect(suggestedPreset(null, true)).toBeNull();
  });
});
