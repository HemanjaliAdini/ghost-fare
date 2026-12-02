/**
 * occupancy.ts – reads how many people a quote is priced for and how they share.
 * Pure text parsing. A missing number is reported as null, never guessed.
 */

export type SharingKind = 'single' | 'double' | 'triple' | 'family' | 'unknown';

export interface Occupancy {
  /** null when the wording gives no count. */
  adults: number | null;
  children: number;
  infants: number;
  sharing: SharingKind;
  /** The room wording says people share ("sharing", "twin", "double"). */
  sharesRoom: boolean;
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const num = (s: string | undefined): number | null => {
  if (!s) return null;
  const n = /^\d+$/.test(s) ? parseInt(s, 10) : WORDS[s.toLowerCase()];
  return n !== undefined && Number.isFinite(n) ? n : null;
};

const COUNT = '(\\d+|one|two|three|four|five|six)';

export function parseOccupancy(travellers: string, roomType = ''): Occupancy {
  const t = travellers;
  const adultM = new RegExp(`\\b${COUNT}\\s*(?:adults?|pax|persons?|people|travell?ers?|guests?)\\b`, 'i').exec(t);
  const childM = new RegExp(`\\b${COUNT}\\s*(?:child(?:ren)?|kids?|chd)\\b`, 'i').exec(t);
  const infantM = new RegExp(`\\b${COUNT}\\s*(?:infants?|inf|babies|baby)\\b`, 'i').exec(t);
  let adults = num(adultM?.[1]);
  if (adults === null) {
    if (/\b(?:couple|honeymoon)\b/i.test(t)) adults = 2;
    else if (/\b(?:solo|single traveller|single traveler|alone)\b/i.test(t)) adults = 1;
    else if (/^\s*(?:an?\s+)?adult\s*$/i.test(t)) adults = 1;
  }
  const children = num(childM?.[1]) ?? (/\b(?:child|kid)\b/i.test(t) ? 1 : 0);
  const infants = num(infantM?.[1]) ?? (/\b(?:infant|baby)\b/i.test(t) ? 1 : 0);

  const room = roomType.toLowerCase();
  const sharesRoom = /twin|double|shar(?:ing|ed)|2\s*(?:beds?|adults?)|triple|queen|king/.test(room);
  let sharing: SharingKind = 'unknown';
  if (/family|quad/.test(room) || children + infants > 0) sharing = 'family';
  else if (adults !== null && adults >= 3) sharing = 'triple';
  else if (adults === 2 || /twin|double|queen|king/.test(room)) sharing = 'double';
  else if (adults === 1 || /single/.test(room)) sharing = 'single';
  return { adults, children, infants, sharing, sharesRoom };
}
