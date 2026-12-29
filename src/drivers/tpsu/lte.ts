/**
 * TP-Link بشريحة على الواجهة الجديدة (Archer MR505 — ٢٩ ديسمبر ٢٠٢٦) — منطق صافي، قراءة بس.
 * المصدر: تسجيل عضو router-TP-Link-Archer-MR505--1229-2056/2052: أرقام البلوكات وخاناتها من js/su/frame2.js (DataBlock)،
 * والتحويلات من modules/advanced/network/networkStatus/models.js (SNR/10 · العرض/1000 · 1 = أساسي و2 = ثانوي).
 * مؤكد ميداني (FULL-1229-2256): B7 أساسي + B3 ثانوي بنفس أرقام صفحة العضو. CQI/RI/MCS أصفار دايماً، وSNR الثانوي صفر = ما يعطيه.
 * ما نقرا 137 (IMSI/ICCID) ولا 164 (IMEI)، و140 نخفي منه رقم الشريحة. تثبيت الترددات (149) ما انفتح: صفحة mobileWan/controllers.js ما انسجّلت، فخطوات الكتابة ما نعرفها.
 */
import type { Carrier, CellTower, LabItem, NetworkInfo, Signal, SmsMessage, Traffic } from '../types';
import type { SuBlock } from './parse';

export const SL = { usage: '139|1,0,0', link: '140|1,0,0', isp: '144|1,0,0', cells: '151|1,0,0', wan: '153|1,0,0' } as const;
/** زيادة على قراءات FULL للراوتر اللي فيه شريحة: الأنتنا/وضع الشبكة (143) · البحث عن شبكة (148) · الترددات (149) */
export const SL_DUMP = [SL.usage, SL.link, '141|1,0,0', '143|1,0,0', SL.isp, '148|1,0,0', '149|1,0,0', SL.cells, SL.wan];

/** فيه شريحة؟ من معلومات الجهاز (0): MR505 ‏= «4G+ Cat6 AC1200 …». راوترات Archer C/A ما فيها أي من الاثنين */
export function suHasSim(b?: SuBlock): boolean {
  return /\b(MR|NX)\d{2,4}/i.test(b?.f.modelName ?? '') || /(^|\s)[45]G\+?(\s|$)|\bLTE\b/i.test(b?.f.fullName ?? '');
}

const num = (v: string | undefined, lo: number, hi: number, div = 1) => {
  if (v === undefined || v.trim() === '') return undefined;
  const n = Number(v) / div;
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};
const id = (v?: string) => (v && /^\d+$/.test(v.trim()) && Number(v) > 0 ? v.trim() : undefined);
/** PCI صفر رقم صحيح */
const pciOf = (v?: string) => (v && /^\d+$/.test(v.trim()) && Number(v) <= 1007 ? v.trim() : undefined);
const mhz = (v?: string) => num(v, 1, 400, 1000);
const isLte = (r: Record<string, string>) => r.networkType === '3' || r.networkType === '7';
const isNr = (r: Record<string, string>) => r.networkType === '8';

interface Cell { r: Record<string, string>; tech: 'LTE' | 'NR'; band?: number; rsrp?: number; rsrq?: number; sinr?: number }
const cellOf = (r: Record<string, string>): Cell => {
  const nr = isNr(r);
  return {
    r, tech: nr ? 'NR' : 'LTE', band: num(r.band, 1, 512),
    rsrp: num(nr ? r.SSRSRP : r.RSRP, -150, -20), rsrq: num(nr ? r.SSRSRQ : r.RSRQ, -45, -0.1), sinr: r.cellConnectionStatus === '2' && Number(nr ? r.SSSINR : r.SNR) === 0 ? undefined : num(nr ? r.SSSINR : r.SNR, -30, 50, 10),
  };
};
function split(b?: SuBlock) {
  const rows = (b?.rows ?? []).filter(r => r.cellConnectionStatus === '1' || r.cellConnectionStatus === '2');
  const pick = (f: (r: Record<string, string>) => boolean, s: string) => rows.filter(r => f(r) && r.cellConnectionStatus === s).map(cellOf);
  return {
    lte: pick(isLte, '1')[0], nr: pick(isNr, '1')[0], lteSec: pick(isLte, '2'), nrSec: pick(isNr, '2'),
    utran: rows.find(r => (r.networkType === '2' || r.networkType === '4') && r.cellConnectionStatus === '1'),
  };
}

/** networkType في lteLinkCfgModel */
export const suMode = (t?: string) => ({ '1': '2G', '2': '3G', '3': '4G', '4': '3G', '5': '2G', '6': '3G', '7': '4G+', '8': '5G' } as Record<string, string>)[t ?? ''];

export function suSignal(b: Record<string, SuBlock>): Signal {
  const { lte, nr, utran } = split(b[SL.cells]);
  const s: Signal = { network: suMode(b[SL.link]?.f.networkType) };
  if (lte) {
    const r = lte.r, bw = mhz(r.downBandWidth), ub = mhz(r.upBandWidth), cid = id(r.cid);
    Object.assign(s, {
      band: lte.band ? `B${lte.band}` : undefined, cellId: cid, enodebId: cid && Number(cid) > 255 ? String(Math.floor(Number(cid) / 256)) : undefined,
      pci: pciOf(r.PCI), tac: id(r.TAC), earfcn: id(r.ARFCN), dlBandwidth: bw ? `${bw}MHz` : undefined, ulBandwidth: ub ? `${ub}MHz` : undefined,
      rsrp: lte.rsrp, rsrq: lte.rsrq, sinr: lte.sinr, cqi: num(r.CQI, 1, 15), dlMcs: num(r.downMCS, 1, 31), ulMcs: num(r.upMCS, 1, 31), dlStreams: num(r.RI, 1, 8),
      txPower: r.txPowerPUCCH && r.txPowerPUCCH !== '0' ? num(r.txPowerPUCCH, -60, 30, 10) : undefined,
    });
  } else if (utran) {
    const band = num(utran.band, 1, 32);
    Object.assign(s, { band: band ? `B${band}` : undefined, cellId: id(utran.cid), rssi: num(utran.RSSI, -130, -20) });
  }
  if (nr) {
    const r = nr.r, bw = mhz(r.downBandWidth);
    Object.assign(s, {
      nrBand: nr.band ? `n${nr.band}` : undefined, nrPci: pciOf(r.PCI), nrArfcn: id(r.ARFCN), nrDlBandwidth: bw ? `${bw}MHz` : undefined,
      nrRsrp: nr.rsrp, nrRsrq: nr.rsrq, nrSinr: nr.sinr, nrCqi: num(r.CQI, 1, 15), nrDlMcs: num(r.downMCS, 0, 31), nrRank: num(r.RI, 1, 8),
    });
  }
  return s;
}

export function suCarriers(b?: SuBlock): Carrier[] {
  const x = split(b);
  const one = (c: Cell | undefined, role: 'PCC' | 'SCC'): Carrier[] => (c?.band
    ? [{ tech: c.tech, band: c.band, role, arfcn: id(c.r.ARFCN), pci: pciOf(c.r.PCI), bandwidth: mhz(c.r.downBandWidth), rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr }] : []);
  return [...one(x.lte, 'PCC'), ...x.lteSec.flatMap(c => one(c, 'SCC')), ...one(x.nr, 'PCC'), ...x.nrSec.flatMap(c => one(c, 'SCC'))];
}
export function suCells(b?: SuBlock): CellTower[] {
  const x = split(b);
  const one = (c: Cell, kind: CellTower['kind']): CellTower => ({ kind, tech: c.tech, arfcn: id(c.r.ARFCN), band: c.band, pci: pciOf(c.r.PCI), cellId: id(c.r.cid), rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr });
  return [...[x.lte, x.nr].filter((c): c is Cell => !!c).map(c => one(c, 'serving')), ...[...x.lteSec, ...x.nrSec].map(c => one(c, 'secondary'))];
}

/** simStatus: ‏0-2 ما فيه شريحة أو خطأ · 3 جاهزة · 4 مقفولة PIN · 5 انفتحت · 6 تبي PUK · 7 مقفولة نهائي */
export function suNet(b: Record<string, SuBlock>, supports5g: boolean): NetworkInfo {
  const l = b[SL.link]?.f, p = b[SL.isp]?.f, w = b[SL.wan]?.f;
  const sim = ({ '0': 'absent', '1': 'absent', '2': 'absent', '4': 'pin', '6': 'puk', '7': 'puk' } as Record<string, NetworkInfo['sim']>)[l?.simStatus ?? ''];
  return {
    operator: p?.ispName?.trim() || p?.spn?.trim() || undefined, mode: suMode(l?.networkType), supports5g,
    connected: w?.status === undefined ? undefined : w.status === '2', ...(sim ? { sim } : {}),
  };
}
/** curRx/curTx بالبايت في الثانية (الصفحة تعرضها KB/s بالقسمة على ١٠٢٤) */
export const suLteTraffic = (b?: SuBlock): Traffic | null => {
  const d = num(b?.f.curRxSpeed, 0, 1e12), u = num(b?.f.curTxSpeed, 0, 1e12);
  return d === undefined || u === undefined ? null : { downBytesPerSec: d, upBytesPerSec: u, connectedSecs: 0 };
};

/* ═══ الرسائل (٢٩ ديسمبر) — من networkMap/mapSms و sms/newMessage (models.js + controllers.js) حق MR505 ═══
 * «sms -refresh unreadBox|sendBox pageNum:N» ثم قراءة البلوك · «sms -read index:N» · «sms -send index:-1 to:… content:…»
 * والنتيجة في 141 smsSendResult: ‏0/1 وصلت · 2/3 فشلت · 4 لسا ترسل. الوارد (156) قراءة بس: أمر تحديثه وأمر الحذف ما شفناهم.
 */
export const SM = { result: '141|1,0,0', inbox: '156|1,0,0', sent: '157|1,0,0', unread: '159|1,0,0' } as const;
export const smsCmd = {
  unread: 'sms -refresh unreadBox pageNum:1',
  sent: 'sms -refresh sendBox pageNum:1',
  read: (index: string) => `sms -read index:${index}`,
  send: (to: string, text: string) => `sms -send index:-1 to:${to} content:${text}`,
};
/** doEscapeChar في الصفحة: 18 = سطر جديد، 17 = \r */
const smsText = (t = '') => t.replace(/\x12/g, '\n').replace(/\x11/g, '');
export function suSms(b: SuBlock | undefined, who: 'from' | 'to'): SmsMessage[] {
  return (b?.rows ?? []).filter(r => r.index && r.index !== '0' && (r[who] || r.content))
    .map(r => ({ index: r.index, phone: r[who] ?? '', content: smsText(r.content), date: r.recvTime ?? r.sendTime ?? '', unread: who === 'from' && Number(r.unread) > 0 }));
}
/** الوارد + غير المقروء بدون تكرار (نفس الرسالة تطلع في الاثنين) */
export function suInbox(all: SmsMessage[], unread: SmsMessage[]): SmsMessage[] {
  const same = (a: SmsMessage, z: SmsMessage) => a.phone === z.phone && a.date === z.date && a.content === z.content;
  return [...unread.filter(u => !all.some(a => same(a, u))), ...all];
}
/** حد الصفحة: ٧٦٥ حرف إنجليزي أو ٣٣٥ لو فيها عربي */
export const smsMax = (t: string) => (/[^\x00-\x7f]/.test(t) ? 335 : 765);

/** ملفات صفحات ثابتة ناقصتنا (كود الواجهة، بدون بيانات) — التطبيق يسحبها مع FULL بدل ما يسجّل العضو كل صفحة. المسارات من config/modules.json */
const PAGE = (p: string, ...f: string[]) => f.map(x => `/modules/advanced/${p}/${x}`);
export const SL_PAGES = [
  ...PAGE('network/mobileWan', 'controllers.js', 'view.html'),
  ...PAGE('sms/smsInbox', 'controllers.js', 'models.js'), ...PAGE('sms/smsOutbox', 'models.js'),
  ...PAGE('network/ussd', 'controllers.js', 'models.js'), ...PAGE('network/dataSettings', 'controllers.js', 'models.js'),
  ...PAGE('nat/portForwarding', 'controllers.js', 'models.js'), ...PAGE('network/pinManagement', 'controllers.js', 'models.js'),
];

const gb = (n: number) => `${(n / 1024 ** 3).toFixed(2)} GB`;
/** معلومات من الراوتر نفسه للعرض (شاشة «مزايا تجريبية») */
export function suInfo(b: Record<string, SuBlock>): LabItem[] {
  const u = b[SL.usage]?.f ?? {}, d = b['149|1,0,0']?.f ?? {}, out: LabItem[] = [];
  const total = num(u.totalStatistics, 0, 1e16), lim = num(u.limitation, 1, 1e16);
  const rows = [
    ...(total === undefined ? [] : [{ label: 'المستخدم (تنزيل ورفع)', value: gb(total) }]),
    ...(u.enableDataLimit === '1' && lim ? [{ label: 'حد الباقة في الراوتر', value: gb(lim) }] : []),
  ];
  if (rows.length) out.push({ id: 'su-usage', group: 'الشريحة', kind: 'info', title: 'استهلاك الشريحة', desc: 'من عدّاد الراوتر نفسه', rows });
  /** «3,7» أو «W1;W3;B1;B3» (W = ‏3G ما نعرضها) */
  const bands = (s = '') => s.split(/[,;]/).map(x => /^B?(\d{1,3})$/.exec(x.trim())?.[1]).filter(Boolean).map(x => `B${x}`).join(' · ');
  const br = [
    ...(d.selectedMode === '0' || d.selectedMode === '1' ? [{ label: 'الاختيار', value: d.selectedMode === '1' ? 'يدوي' : 'تلقائي' }] : []),
    ...(bands(d.selectedBand) ? [{ label: 'المختارة', value: bands(d.selectedBand) }] : []),
    ...(bands(d.supportBandList) ? [{ label: 'المدعومة', value: bands(d.supportBandList) }] : []),
  ];
  if (br.length) out.push({ id: 'su-bands', group: 'الشريحة', kind: 'info', title: 'ترددات الراوتر', desc: 'قراءة بس للحين', rows: br });
  return out;
}
export const SIM_TEXT: Record<string, string> = { '0': 'ما فيه شريحة', '1': 'ما فيه شريحة', '2': 'خطأ في الشريحة', '3': 'جاهزة', '4': 'تنتظر رمز PIN', '5': 'جاهزة', '6': 'تنتظر رمز PUK', '7': 'مقفولة نهائي' };
