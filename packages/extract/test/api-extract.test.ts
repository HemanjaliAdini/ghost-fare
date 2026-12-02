/**
 * api-extract.test.ts – R2.6 on the server side: the size guards in api/extract.ts
 * return the friendly size message, and the client shows the same words.
 */
import { describe, it, expect } from 'vitest';
import handler from '../../../api/extract.js';
import { OVERSIZE_FROM_SERVER } from '../../../apps/web/src/lib/upload-messages.js';

interface Res {
  code: number;
  body: Record<string, unknown> | undefined;
  status(c: number): Res;
  json(b: Record<string, unknown>): Res;
}
const res = (): Res => {
  const r: Res = {
    code: 0,
    body: undefined,
    status(c) {
      r.code = c;
      return r;
    },
    json(b) {
      r.body = b;
      return r;
    },
  };
  return r;
};
const call = async (req: Record<string, unknown>): Promise<Res> => {
  const r = res();
  await handler({ method: 'POST', headers: {}, socket: { remoteAddress: '203.0.113.7' }, ...req } as never, r as never);
  return r;
};

describe('api/extract size guards', () => {
  it('a content-length over 4 MB gets 413 and the size hint', async () => {
    const r = await call({ headers: { 'content-length': String(5 * 1024 * 1024) }, body: { slices: [] } });
    expect(r.code).toBe(413);
    expect(r.body?.['message']).toBe(OVERSIZE_FROM_SERVER);
  });

  it('a payload over 4 MB with no content-length gets 413 and the size hint', async () => {
    const big = '/9j/' + 'A'.repeat(4 * 1024 * 1024);
    const r = await call({ headers: {}, body: { slices: [big] } });
    expect(r.code).toBe(413);
    expect(r.body?.['message']).toBe(OVERSIZE_FROM_SERVER);
  });

  it('something that is not a JPEG or PNG (for example a HEIC photo) gets 400', async () => {
    const r = await call({ headers: {}, body: { slices: ['AAAAGGZ0eXBoZWlj'] } });
    expect(r.code).toBe(400);
    expect(String(r.body?.['error'])).toMatch(/JPEG or PNG/);
  });

  it('a missing slices array gets 400', async () => {
    const r = await call({ headers: {}, body: {} });
    expect(r.code).toBe(400);
  });
});
