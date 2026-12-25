// Who to call, by the country the device is in: its time zone, never the language of the
// app (someone in France reading it in English still needs 3114 and 15). France when the
// country is unknown. Pure; the words are lib/safetyText.ts.

export type Country = 'FR' | 'US' | 'GB' | 'IE' | 'other';

const FRANCE = ['Europe/Paris', 'Indian/Reunion', 'Indian/Mayotte', 'America/Martinique', 'America/Guadeloupe', 'America/Cayenne'];
// US and Canada share 988 and 911.
const NORTH_AMERICA =
  /^(US\/|Canada\/|Pacific\/Honolulu$|America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Juneau|Sitka|Nome|Metlakatla|Yakutat|Adak|Boise|Detroit|Indiana\/|Kentucky\/|North_Dakota\/|Menominee|Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Halifax|Moncton|Glace_Bay|Goose_Bay|St_Johns|Regina|Swift_Current|Whitehorse|Dawson|Yellowknife|Iqaluit|Rankin_Inlet|Resolute|Cambridge_Bay|Inuvik|Fort_Nelson|Creston|Dawson_Creek|Atikokan|Blanc-Sablon)($|\/))/;

export function countryOf(zone: string | undefined): Country {
  // No zone, or one that names no place: unknown, so France.
  if (!zone || /^(Etc\/|UTC$|GMT$)/.test(zone) || FRANCE.includes(zone)) return 'FR';
  if (NORTH_AMERICA.test(zone)) return 'US';
  if (zone === 'Europe/London') return 'GB';
  if (zone === 'Europe/Dublin') return 'IE';
  return 'other';
}

export function deviceCountry(): Country {
  try {
    return countryOf(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return 'FR';
  }
}

/** Medical emergency numbers, the one to dial first first. */
export const EMERGENCY: Record<Country, string[]> = { FR: ['15', '112'], US: ['911'], GB: ['999', '112'], IE: ['112', '999'], other: ['112'] };
