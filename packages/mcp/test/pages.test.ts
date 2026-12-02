import { describe, it, expect } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { bytesToSlices, sniffKind, PAGE_WIDTH, MAX_SLICES, TILE_HEIGHT, TILE_OVERLAP } from '../src/pages.js';
import { loadImage } from '@napi-rs/canvas';

function tinyPdf(): Uint8Array {
  const stream = 'BT /F1 18 Tf 20 200 Td (Sample) Tj ET';
  const objs = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf));
}

/**
 * A single very tall, image-only page, like the real agency quotes: one page
 * of width x height points, painted by a raw RGB image XObject stretched over
 * the whole page. pdf.js decodes the image into a scratch canvas, which is the
 * path that used to segfault Node.
 */
function tallImagePdf(width: number, height: number): Uint8Array {
  const iw = 4;
  const ih = 64;
  const pixels = Buffer.alloc(iw * ih * 3);
  for (let i = 0; i < iw * ih; i++) pixels.writeUIntBE(i % 2 ? 0x3366cc : 0xffcc00, i * 3, 3);
  const content = `q ${width} 0 0 ${height} 0 0 cm /Im1 Do Q`;
  const objs: Buffer[] = [
    Buffer.from('<</Type/Catalog/Pages 2 0 R>>'),
    Buffer.from('<</Type/Pages/Kids[3 0 R]/Count 1>>'),
    Buffer.from(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]/Contents 4 0 R/Resources<</XObject<</Im1 5 0 R>>>>>>`),
    Buffer.from(`<</Length ${content.length}>>\nstream\n${content}\nendstream`),
    Buffer.concat([
      Buffer.from(`<</Type/XObject/Subtype/Image/Width ${iw}/Height ${ih}/ColorSpace/DeviceRGB/BitsPerComponent 8/Length ${pixels.length}>>\nstream\n`),
      pixels,
      Buffer.from('\nendstream'),
    ]),
  ];
  const parts: Buffer[] = [];
  let len = 0;
  const push = (b: Buffer): void => {
    parts.push(b);
    len += b.length;
  };
  push(Buffer.from('%PDF-1.4\n'));
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(len);
    push(Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]));
  });
  const xref = len;
  push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`));
  push(Buffer.from(offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')));
  push(Buffer.from(`trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`));
  return new Uint8Array(Buffer.concat(parts));
}

describe('pages', () => {
  it('slices a very tall single-page image PDF (825x12000 pt) without crashing', async () => {
    const { slices } = await bytesToSlices(tallImagePdf(825, 12_000));
    // 12000 px at 825 px wide, 2000 px tiles with 100 px overlap -> 7 tiles.
    expect(slices.length).toBe(Math.ceil((12_000 - TILE_OVERLAP) / (TILE_HEIGHT - TILE_OVERLAP)));
    for (const s of slices) {
      const img = await loadImage(Buffer.from(s, 'base64'));
      expect(img.width).toBe(PAGE_WIDTH);
      expect(img.height).toBeLessThanOrEqual(TILE_HEIGHT);
    }
    // The last tile must contain the image, not blank white.
    const last = await loadImage(Buffer.from(slices.at(-1)!, 'base64'));
    const c = createCanvas(last.width, last.height);
    c.getContext('2d').drawImage(last, 0, 0);
    const px = c.getContext('2d').getImageData(Math.floor(last.width / 2), Math.floor(last.height / 2), 1, 1).data;
    expect(px[0]! + px[1]! + px[2]!).toBeLessThan(255 * 3 - 30);
  }, 30_000);

  it('renders a PDF page to one PNG tile', async () => {
    const { slices } = await bytesToSlices(tinyPdf());
    expect(slices.length).toBe(1);
    const png = Buffer.from(slices[0]!, 'base64');
    expect(sniffKind(png)).toBe('image');
  });

  it('cuts a tall image into overlapping tiles, capped at 12', async () => {
    const c = createCanvas(PAGE_WIDTH, 30_000);
    c.getContext('2d').fillRect(0, 0, 10, 10);
    const { slices } = await bytesToSlices(c.toBuffer('image/png'));
    expect(slices.length).toBe(MAX_SLICES);
  });

  it('rejects other file types', async () => {
    await expect(bytesToSlices(new Uint8Array(Buffer.from('hello')))).rejects.toThrow(/not a PDF/);
  });
});
