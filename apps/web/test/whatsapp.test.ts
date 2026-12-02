import { describe, expect, it } from 'vitest';
import { whatsappUrl } from '../src/lib/whatsapp.js';
import { newSession, buildAskMessage, type Extraction } from '../src/lib/model.js';
import { readFileSync } from 'node:fs';

describe('whatsappUrl', () => {
  it('has no phone number and url-encodes the message', () => {
    const msg = 'Hello & welcome?\n1. Is the ₹5,000 visa fee "all-in"?';
    const url = whatsappUrl(msg);
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(url).not.toMatch(/wa\.me\/\d/);
    const q = url.slice('https://wa.me/?text='.length);
    expect(q).not.toMatch(/[\s&"]/);
    expect(decodeURIComponent(q)).toBe(msg);
  });

  it('round-trips the real ask message, including Séance questions', () => {
    const ex = JSON.parse(readFileSync('fixtures/quote-c.json', 'utf8')) as Extraction;
    const msg = buildAskMessage(newSession(ex), ['How do I get to the station with luggage?']);
    expect(msg).toBeTruthy();
    expect(decodeURIComponent(whatsappUrl(msg ?? '').split('?text=')[1] ?? '')).toBe(msg);
  });
});
