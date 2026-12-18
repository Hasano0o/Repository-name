/**
 * PDF من صورة JPEG — بدون مكتبة (expo-print يحتاج بناء جديد). صفحة A4 والصورة بعرضها.
 * النص العربي داخل الصورة أصلاً، فما نحتاج خطوط. صافي (tests/pdfImage.test.ts).
 */
const ascii = (s: string) => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff; return a; };

/** مقاس JPEG من ترويسته (SOF) */
export function jpegSize(b: Uint8Array): { w: number; h: number; comps: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9] };
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

const PAGE = { w: 595, h: 842, m: 24 };

export function jpegToPdf(jpg: Uint8Array): Uint8Array {
  const size = jpegSize(jpg);
  if (!size || !size.w || !size.h) throw new Error('صورة التقرير ما انقرت');
  const k = Math.min((PAGE.w - PAGE.m * 2) / size.w, (PAGE.h - PAGE.m * 2) / size.h);
  const w = size.w * k, h = size.h * k;
  const f = (n: number) => n.toFixed(2);
  const draw = `q ${f(w)} 0 0 ${f(h)} ${f((PAGE.w - w) / 2)} ${f(PAGE.h - PAGE.m - h)} cm /I Do Q`;
  const parts: Uint8Array[] = [];
  const at: number[] = [];
  let len = 0;
  const put = (x: Uint8Array | string) => { const b = typeof x === 'string' ? ascii(x) : x; parts.push(b); len += b.length; };
  const obj = (n: number, body: () => void) => { at[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => {
    put(`<< /Type /XObject /Subtype /Image /Width ${size.w} /Height ${size.h} /ColorSpace /${size.comps === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
    put(jpg); put('\nendstream');
  });
  obj(5, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  const xref = len;
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => `${String(at[n]).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function fromBase64(s: string): Uint8Array {
  const t = s.replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((t.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < t.length; i += 4) {
    const n = [0, 1, 2, 3].map(j => (i + j < t.length ? B64.indexOf(t[i + j]) : 0));
    const v = (n[0] << 18) | (n[1] << 12) | (n[2] << 6) | n[3];
    if (o < out.length) out[o++] = (v >> 16) & 255;
    if (o < out.length) out[o++] = (v >> 8) & 255;
    if (o < out.length) out[o++] = v & 255;
  }
  return out;
}
