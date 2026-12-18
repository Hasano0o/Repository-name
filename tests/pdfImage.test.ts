import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jpegSize, jpegToPdf, fromBase64 } from '../src/utils/pdfImage';

// ترويسة JPEG صغيرة: SOI + APP0 + SOF0 (200×300) + EOI
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, 0x01, 0x2c, 0, 200, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);

test('مقاس JPEG من الترويسة', () => {
  assert.deepEqual(jpegSize(JPG), { w: 200, h: 300, comps: 3 });
  assert.equal(jpegSize(new Uint8Array([1, 2, 3])), null);
});
test('PDF: عناوين xref تطابق مواقع الكائنات فعلاً والصورة كاملة داخله', () => {
  const pdf = jpegToPdf(JPG);
  const s = Buffer.from(pdf).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4') && s.endsWith('%%EOF\n'));
  const x = Number(s.match(/startxref\n(\d+)/)![1]);
  assert.equal(s.slice(x, x + 4), 'xref');
  const offs = [...s.slice(x).matchAll(/(\d{10}) 00000 n/g)].map(m => Number(m[1]));
  offs.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`)));
  assert.ok(s.includes(Buffer.from(JPG).toString('latin1')));
  assert.throws(() => jpegToPdf(new Uint8Array(10)));
});
test('base64 يرجع نفس البايتات بكل أطوال الحشو', () => {
  for (const n of [1, 2, 3, 29]) {
    const b = Buffer.from(JPG.slice(0, n));
    assert.deepEqual(Buffer.from(fromBase64('data:image/jpeg;base64,' + b.toString('base64'))), b);
  }
});
