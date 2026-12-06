/**
 * ويدجت الأندرويد «مرسوم من التطبيق» (طلب حسن ٥ ديسمبر: «نخلي قوقل تقبل نفس الآيفون» — تعديل التصميم بدون بناء).
 * التطبيق يرسم كل حجم SVG بمقاس الويدجت الحقيقي (dp)، والكود الأصلي (SignalWidgetProvider) يحوّله صورة بـ AndroidSVG.
 * أي تعديل هنا يوصل بالتحديث عن بعد. لو الرسم فشل بالجوال ← يرجع للتصميم الأصلي (XML) لحاله.
 * منطق صافي (tests/widgetSvg.test.ts) — بدون react-native.
 *
 * قواعد AndroidSVG: rect/circle/path/line/text/linearGradient بس — بدون filter ولا foreignObject ولا CSS.
 * النص العربي: text-anchor="end" لليمين. المقاسات بالـ dp (وحدة SVG = 1dp).
 */
import type { WidgetProps, WRow } from './widgetProps';

export type WidgetKind = 'hero' | 'slim' | 'duo' | 'full';
export type WidgetSize = { w: number; h: number };
/** bottom: مسارات أزرار الشريط السفلي (٣ — يسار ← يمين) أو null؛ الضغط على أي مكان ثاني يفتح `open` */
export type WidgetArt = { v: number; svg: string; open: string; bottom: string[] | null };

export const ART_VERSION = 1;
/** أحجام افتراضية (لو الجوال ما أعطانا المقاس للحين) — نفس minWidth/minHeight تقريباً */
export const DEFAULT_SIZE: Record<WidgetKind, WidgetSize> = {
  hero: { w: 320, h: 150 }, slim: { w: 320, h: 64 }, duo: { w: 320, h: 150 }, full: { w: 320, h: 320 },
};
/** الشريط السفلي في «تفاصيل متقدمة» — نفس قيم الطبقة الأصلية (bw_svg.xml): ارتفاع ٤٠ + هامش ١٠ */
export const BOTTOM_H = 40;
export const PAD = 10;

const LVL = ['#F87171', '#FBBF24', '#34D399', '#22D3EE'];
const LVL_DARK = ['#DC2626', '#D97706', '#059669', '#0891B2'];
const VERDICT_BG = ['#DC2626', '#D97706', '#16A34A', '#0891B2'];
const FONT = 'sans-serif';
/** بدون كلمة إنجليزية وسط العربي — اتجاه النص المختلط يتلخبط في الرسم */
export const OPEN_ONCE = 'افتح التطبيق مرة';

export const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => Math.round(v * 10) / 10;
/** عرض النص التقريبي (ما فيه قياس حقيقي في SVG) */
export function textW(t: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of String(t)) {
    const c = ch.codePointAt(0)!;
    w += c >= 0x600 && c <= 0x6ff ? 0.52 : /[0-9]/.test(ch) ? 0.56 : ch === '-' ? 0.36 : ch === ' ' ? 0.28 : /[A-Z]/.test(ch) ? 0.66 : c > 0x2000 ? 1 : 0.55;
  }
  return w * size * (bold ? 1.06 : 1);
}

function txt(x: number, y: number, s: string, size: number, fill: string, o: { bold?: boolean; anchor?: 'start' | 'middle' | 'end'; op?: number } = {}) {
  return `<text x="${n(x)}" y="${n(y)}" font-family="${FONT}" font-size="${size}"${o.bold ? ' font-weight="bold"' : ''} fill="${fill}"${o.anchor && o.anchor !== 'start' ? ` text-anchor="${o.anchor}"` : ''}${o.op !== undefined ? ` fill-opacity="${o.op}"` : ''}>${esc(s)}</text>`;
}
const rect = (x: number, y: number, w: number, h: number, r: number, fill: string, extra = '') =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" rx="${n(r)}" fill="${fill}"${extra}/>`;
/** شريحة نص بخلفية — ترجع [svg, العرض] */
function chip(x: number, y: number, s: string, size: number, bg: string, fg = '#FFFFFF', anchor: 'start' | 'middle' | 'end' = 'start', padX = 9): [string, number] {
  const w = textW(s, size, true) + padX * 2, h = size + 8;
  const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
  return [rect(x0, y, w, h, h / 2, bg) + txt(x0 + w / 2, y + h / 2 + size * 0.36, s, size, fg, { bold: true, anchor: 'middle' }), w];
}
function grad(id: string, stops: string[], x2 = 1, y2 = 0) {
  const s = stops.map((c, i) => `<stop offset="${stops.length === 1 ? 0 : n(i / (stops.length - 1))}" stop-color="${c}"/>`).join('');
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${s}</linearGradient>`;
}
const DEFS = `<defs>${grad('hero', ['#0A2A9C', '#1F4FE0', '#5B3BD6'])}${grad('light', ['#E9EEFF', '#F7F9FF'], 0, 1)}${grad('c5', ['#1E6BFF', '#1A3A9E'], 1, 1)}${grad('c4', ['#7B4DE8', '#2E2A8A'], 1, 1)}${grad('track', ['#F87171', '#FB923C', '#FACC15', '#4ADE80', '#22D3EE'])}</defs>`;

/** شريط الإشارة بمؤشر أبيض */
function bar(x: number, y: number, w: number, pos: number, h = 6) {
  const cx = x + Math.max(h, Math.min(w - h, pos * w));
  return rect(x, y, w, h, h / 2, 'url(#track)') + `<circle cx="${n(cx)}" cy="${n(y + h / 2)}" r="${n(h)}" fill="#FFFFFF" stroke="#000000" stroke-opacity="0.2" stroke-width="1"/>`;
}

/** برج بسيط (خطوط + موجات) */
function tower(cx: number, top: number, s: number, op = 0.9) {
  const b = top + s, w = s * 0.32;
  const st = `stroke="#FFFFFF" stroke-opacity="${op}" stroke-width="${n(s * 0.04)}" fill="none" stroke-linecap="round"`;
  return `<path d="M${n(cx)} ${n(top + s * 0.28)} L${n(cx - w)} ${n(b)} M${n(cx)} ${n(top + s * 0.28)} L${n(cx + w)} ${n(b)} M${n(cx - w * 0.55)} ${n(top + s * 0.68)} L${n(cx + w * 0.55)} ${n(top + s * 0.68)} M${n(cx - w * 0.78)} ${n(top + s * 0.86)} L${n(cx + w * 0.78)} ${n(top + s * 0.86)}" ${st}/>`
    + `<circle cx="${n(cx)}" cy="${n(top + s * 0.24)}" r="${n(s * 0.05)}" fill="#FFFFFF" fill-opacity="${op}"/>`
    + [0.16, 0.28].map(r => `<path d="M${n(cx - s * r)} ${n(top + s * 0.24 - s * r * 0.9)} A${n(s * r * 1.3)} ${n(s * r * 1.3)} 0 0 0 ${n(cx - s * r)} ${n(top + s * 0.24 + s * r * 0.9)} M${n(cx + s * r)} ${n(top + s * 0.24 - s * r * 0.9)} A${n(s * r * 1.3)} ${n(s * r * 1.3)} 0 0 1 ${n(cx + s * r)} ${n(top + s * 0.24 + s * r * 0.9)}" ${st}/>`).join('');
}

const wrap = (s: WidgetSize, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${n(s.w)}" height="${n(s.h)}" viewBox="0 0 ${n(s.w)} ${n(s.h)}" preserveAspectRatio="xMidYMid meet">${DEFS}${body}</svg>`;

/** «دمج 3 · 45MHz» — العربي والإنجليزي نصين منفصلين (الاتجاه المختلط يتلخبط) */
function subLine(cx: number, y: number, sub: string, size: number, fill: string): string {
  const m = sub.match(/^دمج (\d+)(?: · (.+))?$/);
  if (!m) return txt(cx, y, sub, size, fill, { anchor: 'middle' });
  const ar = `دمج ${m[1]}`, en = m[2] ? `${m[2]} · ` : '';
  const wa = textW(ar, size), we = textW(en, size), x0 = cx - (wa + we) / 2;
  return (en ? txt(x0, y, en, size, fill) : '') + txt(x0 + we + wa, y, ar, size, fill, { anchor: 'end' });
}

const routerPath = (p: WidgetProps | null) => (p && p.id ? `router/${p.id}` : '');

// ═══ بطاقة الإشارة ٤×٢ ═══
function hero(p: WidgetProps | null, s: WidgetSize): string {
  const { w, h } = s;
  let b = rect(0.5, 0.5, w - 1, h - 1, 24, 'url(#hero)', ' stroke="#5577FF" stroke-width="1"');
  const tw = Math.min(h * 0.62, w * 0.3);
  b += tower(w - 14 - tw / 2, 6, tw);
  b += txt(w - 14, h - 12, 'Bandly', 15, '#FFFFFF', { bold: true, anchor: 'end' });
  const x = 14, big = Math.max(28, Math.min(42, h * 0.27));
  const top = Math.max(10, (h - (22 + big + 14 + 26)) / 2);
  b += chip(x, top, p ? `⚡ ${p.tech}` : 'Bandly', 12, '#FFFFFF33')[0];
  const ny = top + 22 + big * 0.92;
  const num = p ? p.rsrp : '—';
  b += txt(x, ny, num, big, '#FFFFFF', { bold: true });
  if (p) b += txt(x + textW(num, big, true) + 5, ny - 2, 'dBm', 14, '#DCE3FF');
  const bw = Math.min(170, w * 0.5);
  if (p) b += bar(x, ny + 8, bw, p.pos);
  const vy = ny + 22;
  if (p) b += chip(x, vy, `✓ ${p.verdict}`, 13, VERDICT_BG[Math.max(0, Math.min(3, p.level))])[0];
  else b += txt(x, vy + 14, OPEN_ONCE, 13, '#FFFFFF', { bold: true });
  return wrap(s, b);
}

// ═══ الشريط ٤×١ ═══
function slim(p: WidgetProps | null, s: WidgetSize): string {
  const { w, h } = s, cy = h / 2;
  let b = rect(0, 0, w, h, Math.min(24, h / 2), '#F5F7FF');
  // «★ Bandly» يسار
  const pw = textW('★ Bandly', 14, true) + 26, ph = h - 12;
  b += rect(6, 6, pw, ph, ph / 2, '#0F1B3D') + txt(6 + pw / 2, cy + 5, '★ Bandly', 14, '#FFFFFF', { bold: true, anchor: 'middle' });
  const m = p ? (p.r4 ?? p.r5) : null;
  const both = !!(p && p.r4 && p.r5);
  const right = both ? w - 6 - (textW(`5G ${p!.r5!.rsrp}`, 14, true) + 20) - 6 : w - 6;
  const midL = 6 + pw + 8;
  // الرقم يمين (قبل شريحة 5G) — نحسب عرضه أول
  let numGroup = '', numW = 0;
  if (m) {
    const col = LVL_DARK[Math.max(0, Math.min(3, m.level))];
    const num = String(m.rsrp), w1 = textW(num, 20, true);
    numW = Math.max(w1 + 2 + textW('dBm', 10), textW(`● ${m.verdict}`, 10, true));
    const cx = right - 4 - numW / 2, x0 = cx - (w1 + 2 + textW('dBm', 10)) / 2;
    numGroup = txt(x0, cy + 3, num, 20, col, { bold: true }) + txt(x0 + w1 + 2, cy + 3, 'dBm', 10, '#64748B')
      + txt(cx, cy + 17, `● ${m.verdict}`, 10, col, { bold: true, anchor: 'middle' });
  } else {
    numW = textW(OPEN_ONCE, 10, true);
    numGroup = txt(right - 4 - numW / 2, cy + 4, OPEN_ONCE, 10, '#64748B', { bold: true, anchor: 'middle' });
  }
  // الترددات في الباقي — تصغر/تختصر لو ضاقت
  const space = right - 4 - numW - 10 - midL;
  const tech = p && p.r4 ? (p.sub.startsWith('دمج') ? '4G+' : '4G') : '5G';
  let bands = m ? m.band : '';
  let label = m ? `${tech} · ${bands}` : 'Bandly', fs = 13;
  if (textW(label, fs, true) + 18 > space) fs = 11;
  if (m && textW(label, fs, true) + 18 > space) { bands = bands.replace(/ \+ /g, '+'); label = `${tech} ${bands}`; }
  if (m && textW(label, fs, true) + 18 > space) { const l = bands.split('+'); label = `${tech} ${l[0]}+${l.length - 1}`; }
  const c1 = midL + space / 2;
  const [chipSvg, cw] = chip(0, 0, label, fs, '#2E7BFF');
  const sub = p?.sub ?? '';
  const chipY = sub ? cy - 17 - (fs - 11) / 2 : cy - (fs + 8) / 2;
  b += `<g transform="translate(${n(c1 - cw / 2)} ${n(chipY)})">${chipSvg}</g>`;
  if (sub) b += subLine(c1, cy + 16, sub, 10, '#64748B');
  b += numGroup;
  if (both) {
    const t = `5G ${p!.r5!.rsrp}`, tw2 = textW(t, 14, true) + 20;
    b += rect(w - 6 - tw2, cy - 11, tw2, 22, 11, '#8B5CF6') + txt(w - 6 - tw2 / 2, cy + 5, t, 14, '#FFFFFF', { bold: true, anchor: 'middle' });
  }
  return wrap(s, b);
}

/** بطاقة 4G أو 5G (المتوسط والكبير) */
function card(x: number, y: number, w: number, h: number, r: WRow | null, tech: '4G' | '5G'): string {
  let b = rect(x, y, w, h, 18, tech === '5G' ? 'url(#c5)' : 'url(#c4)');
  const t = tech === '4G' && r && r.band.includes('+') ? '4G+' : tech;
  const label = r ? `${t} · ${r.band}` : tech;
  b += chip(x + w - 10, y + 10, label.length > 20 ? label.slice(0, 19) + '…' : label, 12, tech === '5G' ? '#2E7BFF' : '#8B5CF6', '#FFFFFF', 'end')[0];
  const big = Math.max(22, Math.min(30, h * 0.24));
  const ny = y + 10 + 20 + 6 + big * 0.9;
  if (!r) {
    b += txt(x + 10, ny, '—', big, '#FFFFFF', { bold: true });
    b += txt(x + w / 2, y + h - 12, tech === '5G' ? '5G ما شبك' : 'ما فيه قراءة', 11, '#E5EDFF', { anchor: 'middle' });
    return b;
  }
  const num = String(r.rsrp);
  b += txt(x + 10, ny, num, big, '#FFFFFF', { bold: true }) + txt(x + 10 + textW(num, big, true) + 3, ny - 2, 'dBm', 12, '#DCE3FF');
  b += bar(x + 10, ny + 8, w - 20, r.pos, 5);
  const q: string[] = [];
  if (r.sinr !== null) q.push(`SINR ${r.sinr}`);
  if (r.rsrq !== null) q.push(`RSRQ ${r.rsrq}`);
  const qy = Math.min(y + h - 10, ny + 30);
  b += txt(x + w / 2, qy, q.join(' • ') || r.verdict, 11, '#E5EDFF', { anchor: 'middle' });
  // بطاقة طويلة («تفاصيل متقدمة») ← الحكم تحت
  if (h >= 150 && q.length) b += chip(x + w / 2, y + h - 34, r.verdict, 12, VERDICT_BG[Math.max(0, Math.min(3, r.level))], '#FFFFFF', 'middle')[0];
  return b;
}

// ═══ 4G و5G ٤×٢ ═══
function duo(p: WidgetProps | null, s: WidgetSize): string {
  const { w, h } = s;
  let b = rect(0.5, 0.5, w - 1, h - 1, 24, 'url(#light)', ' stroke="#DCE3F5" stroke-width="1"');
  const foot = 20, cw = (w - PAD * 2 - 8) / 2, ch = h - PAD * 2 - foot;
  b += card(PAD, PAD, cw, ch, p?.r5 ?? null, '5G');
  b += card(PAD + cw + 8, PAD, cw, ch, p?.r4 ?? null, '4G');
  b += txt(w - PAD - 4, h - PAD - 3, p ? [p.carrier, p.at].filter(Boolean).join(' · ') : OPEN_ONCE, 11, '#70799B', { anchor: 'end' });
  // ٦ ديسمبر (حسن): حالة الدمج تحت البطاقتين في الخانة اليسار (بدل «Bandly») — «دمج 3 · 45MHz» / «تردد واحد»
  const caSub = p?.sub ?? '';
  if (caSub) b += subLine(PAD + (w / 2 - PAD) / 2, h - PAD - 3, caSub, 11, caSub.startsWith('دمج') ? '#1D4ED8' : '#70799B');
  else b += txt(PAD + 4, h - PAD - 3, 'Bandly', 12, '#0F1B3D', { bold: true });
  return wrap(s, b);
}

// ═══ تفاصيل متقدمة ٤×٤ ═══
function full(p: WidgetProps | null, s: WidgetSize): string {
  const { w, h } = s;
  let b = rect(0.5, 0.5, w - 1, h - 1, 24, 'url(#light)', ' stroke="#DCE3F5" stroke-width="1"');
  b += txt(w - PAD - 2, PAD + 16, 'Bandly', 18, '#0F1B3D', { bold: true, anchor: 'end' });
  const conn = !p ? OPEN_ONCE : p.connected ? '📶 متصل الآن 🟢' : '📶 منقطع 🔴';
  b += txt(PAD + 2, PAD + 15, conn, 12, '#1E2D4D');
  if (p) b += txt(w - PAD - 2, PAD + 34, [p.name, p.carrier, p.at].filter(Boolean).join(' · '), 11, '#70799B', { anchor: 'end' });
  const top = PAD + 42, bottomTop = h - PAD - BOTTOM_H, tilesH = 56, gap = 8;
  const cardsH = Math.max(90, bottomTop - gap - tilesH - gap - top);
  const cw = (w - PAD * 2 - 8) / 2;
  b += card(PAD, top, cw, cardsH, p?.r5 ?? null, '5G');
  b += card(PAD + cw + 8, top, cw, cardsH, p?.r4 ?? null, '4G');
  // المربعات: الحرارة + ٣ ترددات
  const ty = top + cardsH + gap, tw = (w - PAD * 2 - gap * 3) / 4;
  const tiles: { a: string; b: string; bg: string }[] = [{ a: 'الحرارة', b: p?.temp ? `${p.temp}°C` : '—', bg: '#1E2A5A' }];
  for (const bd of p?.bands ?? []) tiles.push({ a: bd.kind === 'p' ? 'الأساسي' : bd.kind === 's' ? 'الثانوي' : '5G', b: bd.label, bg: bd.kind === 'p' ? '#1E3A8A' : bd.kind === 's' ? '#F59E0B' : '#8B5CF6' });
  tiles.slice(0, 4).forEach((t, i) => {
    const x = w - PAD - (i + 1) * tw - i * gap; // من اليمين
    b += rect(x, ty, tw, tilesH, 16, t.bg) + txt(x + tw / 2, ty + 20, t.a, 10, '#FFFFFF', { anchor: 'middle', op: 0.85 }) + txt(x + tw / 2, ty + 43, t.b, 17, '#FFFFFF', { bold: true, anchor: 'middle' });
  });
  // الأزرار (مناطق الضغط من الطبقة الأصلية فوقها)
  const bw = (w - PAD * 2 - 12) / 3;
  const btns: [string, string, string][] = [['⚙ إعدادات', '#F3F5FC', '#1E2D4D'], ['⟳ تحديث', '#2563EB', '#FFFFFF'], ['المزيد 📊', '#F3F5FC', '#1E2D4D']];
  btns.forEach(([t, bg, fg], i) => {
    const x = PAD + i * (bw + 6);
    b += rect(x, bottomTop, bw, BOTTOM_H, 18, bg) + txt(x + bw / 2, bottomTop + BOTTOM_H / 2 + 5, t, 13, fg, { bold: true, anchor: 'middle' });
  });
  return wrap(s, b);
}

/** الرسمة لحجم واحد — p = null ← «افتح Bandly مرة» */
/** علامة «SVG ✓» الحمراء فوق الويدجت — تجربة مؤقتة، رجّعها false */
export const ART_PROBE = false;

export function widgetArt(kind: WidgetKind, p: WidgetProps | null, size?: Partial<WidgetSize> | null): WidgetArt {
  const d = DEFAULT_SIZE[kind];
  const s = { w: Math.max(120, Math.min(600, size?.w || d.w)), h: Math.max(40, Math.min(600, size?.h || d.h)) };
  let svg = kind === 'slim' ? slim(p, s) : kind === 'duo' ? duo(p, s) : kind === 'full' ? full(p, s) : hero(p, s);
  // علامة تجربة (٦ ديسمبر — تأكدنا: الأندرويد يعرض الرسمة): رجّعها true لو احتجنا نتأكد مرة ثانية
  if (ART_PROBE) svg = svg.replace(/<\/svg>$/, `<rect x="${s.w / 2 - 34}" y="4" width="68" height="18" rx="9" fill="#FF1744"/><text x="${s.w / 2}" y="17" font-family="sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">SVG ✓</text></svg>`);
  const rp = routerPath(p);
  return { v: ART_VERSION, svg, open: rp, bottom: kind === 'full' ? ['settings', rp, p && p.id ? `features/${p.id}` : ''] : null };
}

/** المقاسات من الجوال («hero» → "320,150") */
export function parseSizes(raw: Record<string, unknown> | null | undefined): Partial<Record<WidgetKind, WidgetSize>> {
  const out: Partial<Record<WidgetKind, WidgetSize>> = {};
  for (const k of ['hero', 'slim', 'duo', 'full'] as WidgetKind[]) {
    const m = String(raw?.[k] ?? '').match(/^(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/);
    if (m && +m[1] > 0 && +m[2] > 0) out[k] = { w: +m[1], h: +m[2] };
  }
  return out;
}
