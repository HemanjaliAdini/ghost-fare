/**
 * privacy.ts – keeps personal data out of the message to the agency.
 *
 * The quotes are extracted from images, so a line quoted back to the agency can
 * carry a phone number, an e-mail address, a web address, an id number or a
 * traveller's name. None of it belongs in a message drafted by Ghost Fare.
 * Amounts (₹1,30,329) and times (22:00) are left alone.
 */

const GAP = '…';

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const DOMAIN = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|co|net|org|jp|travel)\b(?:\/\S*)?/gi;
/** Passport (A1234567), PAN (ABCDE1234F) shaped ids. */
const ID_NUMBERS = /\b(?:[A-Z]\d{7}|[A-Z]{5}\d{4}[A-Z])\b/g;
const HONORIFIC_NAME = /\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Shri|Smt)\.?\s+[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)?/gu;
const NAME_LABEL = /\b(?:(?:lead\s+)?(?:traveller|traveler|passenger|guest|customer|client)(?:\s+name)?|booked\s+by|prepared\s+for|contact(?:\s+person)?)\s*:\s*[\p{L}][\p{L}'.\- ]{1,40}/giu;
/** A run of digits with spaces, dashes, dots or brackets, optionally starting with +. */
const PHONE_RUN = /(?<![\d,])\+?\d[\d\s().-]{6,}\d(?![\d,])/g;

function digitCount(s: string): number {
  return (s.match(/\d/g) ?? []).length;
}

/** Replace anything personal in `text` with "…". Returns the text unchanged when there is nothing to remove. */
export function scrubPersonal(text: string): string {
  let out = text;
  out = out.replace(EMAIL, GAP).replace(URL_RE, GAP).replace(DOMAIN, GAP);
  out = out.replace(NAME_LABEL, GAP).replace(HONORIFIC_NAME, GAP);
  out = out.replace(ID_NUMBERS, GAP);
  out = out.replace(PHONE_RUN, (m, offset: number, whole: string) => {
    // Money is not a phone number: keep a run that follows a currency marker.
    const before = whole.slice(0, offset);
    // The marker must be a whole word: "yours 9876543210" is not "Rs 9876543210".
    if (/(?:₹|(?<![\p{L}\d])(?:rs\.?|inr)|¥)\s*$/iu.test(before)) return m;
    return digitCount(m) >= 9 ? GAP : m;
  });
  return out.replace(/(?:…\s*){2,}/g, GAP);
}

/** True when `text` holds an e-mail address, a web address, a phone-like number, an id number or a name. */
export function hasPersonalData(text: string): boolean {
  return scrubPersonal(text) !== text;
}
