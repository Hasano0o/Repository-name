import { plmnOf } from '../../utils/roaming';
import { sha256 } from '@noble/hashes/sha2';
import { ZteLabs } from './labs';
import type { LabItem, DnsConfig } from '../types';
import { sccSigRows } from './caSig';
import { u30Enc, u30NewKey } from './u30crypto';
/** عشوائي آمن — نحمّل expo-crypto وقت الحاجة بس (تشفير U30) */
const u30Rand = async () => { const C = await import('expo-crypto'); return (n: number) => C.getRandomBytes(n); };
import { md5 } from '@noble/hashes/legacy';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import {
  RouterDriver, Capability, Signal, NetworkInfo, Traffic, ConnectedDevice,
  Usage, DeviceDetails, CellTower, BandConfig, ActiveLock, Carrier,
  SignalSnapshot, CellLockState, CellLockTarget, WifiRadio, DeviceTemp, SmsMessage, BatteryInfo, DeviceUsageReport,
} from '../types';
import { http } from '../http';
import { zteLoginHint, orderByHint, zteMultiUserPage, ZteHint } from './loginHint';
import { loadFormula, saveFormula, isBadPassword, markBadPassword, loadAdFormula, saveAdFormula, loadCellTrial, saveCellTrial, CellTrial } from './formulaStore';
import { ZteIo, zteExtras, zteSetUpnp, zteSetDmz, zteSetLedNight, zteSetBandOn, zteSetGuest, zteSetUrlBlocks, zteRadios, zteSetChannel, zteSetAutoRecover, zteSetWifiSleep, zteSetWifiNames, zteFactoryReset } from './extras';
import {
  parsePci, decodeBandMask, encodeBandMask, parseZteCa, bandLabel,
} from '../../utils/normalize';
import { buildSnapshot } from '../../utils/snapshot';
import { noChange, markNoChange } from '../noChange';
import { diag } from '../../services/diag';
import { APN_FIELDS, DNS_PROFILE, MAX_APN, ZteApn, ZteApnState, readApnState, dnsOf, saveBody, defaultBody, deleteBody } from './apnDns';
import { devLab, UNLOCK_TEST_ID } from '../../utils/devLab';
import { runUnlockTest } from './cellUnlockTest';
import { CellTrace, type CellStage } from './cellLog';
import { classifyZteWrite, WRITE_ALLOWED_WHEN_UNVERIFIED } from './writeResult';
import { zteSimState } from './simState';
import { zteNames, zteRename, zteWifi } from '../hostName';

import { LockSnapshot, restoreMismatch } from '../lockSnapshot';
import { ZteNgDriver } from '../zteng';
import { identifyZte, ModelProfile } from '../models';
import { zteUssd } from './ussd';
import { U30_NET_FIELDS, u30Signal, u30Carriers, u30NetBrief, u30Battery } from './u30net';
import { u30SetBands, u30ReadLock, u30Supported, u30Locked, u30CellLocks, u30UnlockAll, u30Neighbors, u30Summary, u30Diff, U30Lock } from './u30';
import { g5cBlock, g5cBlocked, g5cLed, g5cSetLed, g5cLabs, g5cRunLab } from './g5c';
import { ZTE_LOCK_KEYS, ZteLockData, checkComplete, zteDiff, zteSummary, ZTE_PART_LABEL, lteBands, nrBands, lteCell, nrCell } from './lockState';
const sha256Upper = (s: string) => bytesToHex(sha256(utf8ToBytes(s))).toUpperCase();
const sha256Hex = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));
const md5Hex = (s: string) => bytesToHex(md5(utf8ToBytes(s)));

/**
 * PCI/cell_id عند ZTE بالست عشري (f = 15) — نحوّله لعشري.
 * نعتمد parsePci لتفادي اختلافات الصيغ، ونسقط للنص الأصلي لو رجع undefined.
 */
const pciDec = (v?: string): string | undefined => {
  if (v === undefined || v === '') return undefined;
  const n = parsePci(v);
  return n === undefined ? v.trim() : String(n);
};

/** ZTE يعطي PCI البرج الحالي (4G و5G) بالـ hex دايماً حتى لو كله أرقام: "107" = 263 */
const hexPci = (v?: string): string | undefined => {
  if (v === undefined || v === '') return undefined;
  const t = v.trim().replace(/^0x/i, '');
  if (/^[0-9a-f]+$/i.test(t)) {
    const n = parseInt(t, 16);
    if (n >= 0 && n <= 1007) return String(n);
  }
  return pciDec(v);
};

/** رقم التردد 4G من EARFCN */
const LTE_EARFCN: [number, number, number][] = [
  [1, 0, 599], [3, 1200, 1949], [7, 2750, 3449], [8, 3450, 3799], [20, 6150, 6449],
  [28, 9210, 9659], [38, 37750, 38249], [40, 38650, 39649], [41, 39650, 41589],
  [42, 41590, 43589],
];
const lteBandOf = (earfcn?: number) =>
  earfcn === undefined ? undefined : LTE_EARFCN.find(([, a, b]) => earfcn >= a && earfcn <= b)?.[0];

const CODE_TO_ZTE: Record<string, string> = { '00': 'WL_AND_5G', '0803': 'LTE_AND_5G', '03': 'Only_LTE', '08': 'Only_5G' };
const ZTE_TO_CODE: Record<string, string> = Object.fromEntries(Object.entries(CODE_TO_ZTE).map(([k, v]) => [v, k]));

/** ترددات MU5001 المعروفة — لو الراوتر ما قال غير كذا */
const DEFAULT_LTE = [1, 3, 7, 8, 20, 28, 40, 41];
// كل ترددات 5G الشائعة في راوترات ZTE — كانت ٣ بس فكان «عرض الكل» يطلّع n40/n41/n78 فقط
const DEFAULT_NR = [1, 3, 5, 7, 8, 20, 28, 38, 40, 41, 77, 78, 79];
// لو الراوتر رفض القائمة الكاملة وقت فك التثبيت نرجع لهذي
// إعداد المصنع الحقيقي لـ MU5001 (STC، قراءة حية ١٨ أكتوبر بعد ضبط المصنع):
// nr5g_*_band_lock = 40,41,78 — و 4G = B1/3/7/8/20/28/40/41 (= DEFAULT_LTE)، والأقفال "" فاضية.
// «فك التثبيت» يرجّع لهذي القائمة، **مو** لـ DEFAULT_NR (١٣ تردد أغلبها ما يدعمها الجهاز —
// كتابتها تنحفظ وتبقى بعد إعادة التشغيل، والمشتبه الأول في «بدون خدمة لين ضبط المصنع»).
// DEFAULT_NR يبقى للعرض بس (nrSupported)، وما ينكتب على الراوتر أبداً.
const SAFE_NR = [40, 41, 78];
// قائمة واسعة لفك التثبيت لو ما نعرف ترددات الراوتر الأصلية — تشمل ترددات الخليج (B38 وغيره)
const WIDE_LTE = [1, 2, 3, 4, 5, 7, 8, 12, 13, 17, 18, 19, 20, 25, 26, 28, 32, 34, 38, 39, 40, 41, 42, 43, 66, 71];

const bandsFromMask = (hex?: string): number[] => (hex ? decodeBandMask(hex) : []);
const maskFromBands = (bands: number[]) => encodeBandMask(bands);

const nrList = (v?: string) =>
  (v ?? '').split(',').map(x => parseInt(x, 10)).filter(n => Number.isFinite(n) && n > 0);

const num = (v?: string): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = parseFloat(String(v).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : undefined;
};

const pick = (o: Record<string, string>, ...keys: string[]): string | undefined => {
  for (const k of keys) { const v = o[k]; if (v !== undefined && v !== '') return v; }
  return undefined;
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ═══ الرسائل في ZTE: النص يجي ويروح UTF-16BE بصيغة hex (4 خانات لكل حرف) ═══
// المرجع: github.com/teixeluis/zte-lte-modem (Apache-2.0) — sms_data_total / SET_MSG_READ / SEND_SMS
const ucs2Hex = (t: string): string => {
  let out = '';
  for (let i = 0; i < t.length; i++) out += t.charCodeAt(i).toString(16).padStart(4, '0');
  return out.toUpperCase();
};
const fromUcs2Hex = (h: string): string => {
  if (!h || h.length % 4 !== 0 || !/^[0-9a-fA-F]+$/.test(h)) return h ?? '';
  let out = '';
  for (let i = 0; i < h.length; i += 4) out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
  return out;
};
/** "24,10,23,21,50,12,+12" ← تاريخ الراوتر → "2024-10-23 21:50" */
const zteSmsDate = (d: string): string => {
  const f = (d ?? '').split(',').map(x => x.trim());
  if (f.length < 5) return d ?? '';
  const p = (x: string) => x.padStart(2, '0');
  return `20${p(f[0])}-${p(f[1])}-${p(f[2])} ${p(f[3])}:${p(f[4])}`;
};
/** وقت الإرسال بصيغة ZTE: yy;MM;dd;HH;mm;ss;+3 */
const zteSmsNow = (): string => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const tz = -d.getTimezoneOffset() / 60;
  return [p(d.getFullYear() % 100), p(d.getMonth() + 1), p(d.getDate()), p(d.getHours()), p(d.getMinutes()), p(d.getSeconds())]
    .join(';') + ';' + (tz >= 0 ? '+' : '') + tz;
};
/** رقم داخل مدى مقبول — غيره نعتبره غير متوفر (حقول غير موثقة تختلف بين الفيرموير) */
const inRange = (v: string | undefined, lo: number, hi: number): number | undefined => {
  const n = num(v);
  return n !== undefined && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined;
};

/** صيغة كلمة المرور اللي نجحت مع كل راوتر — عشان المرة الجاية نحاول مرة وحدة بس
 *  (كل محاولة غلط تنقص عداد الراوتر، وبعد ٥ غلطات يقفل الدخول دقائق) */
const GOOD_FORMULA = new Map<string, string>();
/** صيغة AD اللي نجحت لكل راوتر (بالذاكرة) */
const AD_LEARNED = new Map<string, string>();
/** راوترات جرّبنا عليها كل صيغ التوقيع وكلها انرفضت (MC801A) — ما نعيد ٩ محاولات كل مرة */
const AD_ALL_FAILED = new Set<string>();
/**
 * الأوامر اللي انرفضت بكل صيغ التوقيع (لكل راوتر). نحكم «يرفض كل الأوامر» بس لو أمرين مختلفين انرفضوا —
 * أمر واحد ممكن يكون مو موجود في هالفيرموير (حجب المواقع في MC801A، قطع الاتصال…) مو توقيع غلط.
 */
const AD_FAILED_CMDS = new Map<string, Set<string>>();

/** تباعد الترددات الفرعية (SCS) لـ 5G — ترددات TDD العالية 30 والباقي 15 */
const NR_SCS30 = new Set([34, 38, 39, 40, 41, 46, 47, 48, 77, 78, 79]);
const nrScs = (band: number) => (NR_SCS30.has(band) ? 30 : 15);

/** أجهزة (حسب العنوان) احتاجت إعادة تشغيل عشان تطبّق قفل البرج */
const rebootToApply = new Set<string>();
/**
 * التثبيت الآمن (٤ ديسمبر): موديلات انفتح لها تثبيت خلية 4G من جديد — نجرّب على MU5001 حسن أول.
 * الحماية: قبل التثبيت نحفظ خليته الأصلية (اللي متصل عليها والراوتر بدون قفل)، ولو الفك بالفاضي انرفض
 * نرجّعه مثبّت عليها (خلية حقيقية = ترجع الخدمة) بدل ما يعلق. 5G يبقى موقوف.
 */
export const SAFE_CELL_MODELS = new Set<string>(['mu5001']);
/**
 * الفك الرسمي (٢٧ ديسمبر): زر unlockCell في hide/network_debug.js — 4G ‏1/1 و5G ‏1,1,1,1 ثم إعادة تشغيل.
 * MC801A وMC888 من صفحتهم نفسها · MU5001 (4G بس) من تجربة حسن الحية: الخانات فضت والخدمة رجعت بدون ضبط مصنع.
 */
const OFFICIAL_UNLOCK_LTE = new Set<string>(['mu5001', 'mc801a', 'mc888']);
const OFFICIAL_UNLOCK_NR = new Set<string>(['mc801a', 'mc888']);
/**
 * الراوتر رد «5» على الدخول = قافله مؤقتاً (service.js) ← لين متى (لكل راوتر).
 * MU5001 (حسن ١٩ ديسمبر، control-1219-224429): login_lock_time ينزل والعدّاد psw_fail_num_str مو صفر،
 * فما كنا نعرف إنه قفل، ونحسب «5» كلمة غلط ونوقف الدخول حتى بعد ما ينفتح القفل.
 */
const LOGIN_LOCK_UNTIL = new Map<string, number>();
/** «جلسة وهمية» (ghost): آخر مرة سوينا دخول بسببها — مرة بالدقيقة بالكثير، عشان ما نتطارد مع جهاز ثاني على نفس الراوتر */
const GHOST_AT = new Map<string, number>();
/** راوترات تبقى حقول الفحص فاضية عندها حتى بعد دخول ناجح (أسماء حقول ثانية) ← ما نعتمد على الفحص فيها */
const GHOST_BLIND = new Set<string>();
/** حقول ما تنقرا إلا بجلسة حقيقية — network_type وmodem_main_state مو منها (ممكن تطلع بدون دخول) */
const GHOST_FIELDS = ['net_select', 'lte_band_lock', 'lte_pci', 'lte_rsrp', 'rsrp', 'lte_rssi', 'rssi', 'Z5g_rsrp', 'nr5g_rsrp'];
/** الخلية الأصلية لكل راوتر (العنوان ← pci/earfcn) — تنحفظ وقت اللقطة قبل أي تثبيت */
const HOME_CELL = new Map<string, { pci: string; earfcn: string }>();
export function _resetZteHomeCells() { HOME_CELL.clear(); }

const lockText = (secs: number) =>
  `الراوتر قفل تسجيل الدخول مؤقتاً بسبب محاولات كثيرة — انتظر ${Math.max(1, Math.ceil(secs / 60))} دقيقة وبعدها جرّب`;

const bandNum = (v?: string): number | undefined => {
  if (!v) return undefined;
  const m = String(v).match(/(\d+)/);
  return m ? parseInt(m[1], 10) : undefined;
};

/**
 * نص الترددات بنفس صيغة هواوي عشان الواجهة تعرض الدمج:
 * "20MHz@500(B1) + 20MHz@1450(B3) + 20MHz@9310(B28)"
 */
function caBandString(r: Record<string, string>): string | undefined {
  const earfcn = r.wan_active_channel || r.lte_ca_pcell_freq || '';
  const pb = bandNum(r.lte_band) ?? bandNum(r.lte_ca_pcell_band)
    ?? bandNum(r.wan_active_band) ?? lteBandOf(num(earfcn));
  if (!pb) return undefined;
  const bw = num(r.lte_ca_pcell_bandwidth);
  const label = bandLabel(pb, 'LTE') ?? ('B' + pb);
  const parts = [(bw ? bw + 'MHz' : '') + (earfcn ? '@' + earfcn : '') + '(' + label + ')'];
  const ca = r.wan_lte_ca || '';
  if (/activ/i.test(ca) && !/deactiv|inactiv/i.test(ca)) {
    for (const row of (r.lte_multi_ca_scell_info || '').split(';')) {
      const f = row.split(',').map(x => x.trim());
      if (f.length < 5) continue;
      const b = bandNum(f[3]) ?? lteBandOf(num(f[4]));
      if (!b) continue;
      const w = num(f[5]);
      const lbl = bandLabel(b, 'LTE') ?? ('B' + b);
      parts.push((w ? w + 'MHz' : '') + '@' + f[4] + '(' + lbl + ')');
    }
  }
  return parts.join(' + ');
}

export class ZteDriver implements RouterDriver {
  id = 'zte';
  name = 'ZTE';
  capabilities: Capability[] = ['signal', 'devices', 'traffic', 'usage', 'reboot', 'cells', 'bandLock', 'sms'];
  // تجربة حقيقية (MU5001، ٤ أكتوبر ٢٠٢٦): التثبيت على برج ما يمسكه يطيّح الخدمة (LIMITED_SERVICE)
  // بس الراوتر يبقى حي، وفك التثبيت + إعادة التشغيل يرجّعه — فالميزة شغالة مع الإرجاع التلقائي.
  // ١٨ أكتوبر (MU5001 حي): الفك بالفاضي يرد failure وما يفك، و0/0 + إعادة التشغيل علّق الراوتر «بدون خدمة»
  // لين ضبط المصنع. ما عندنا فك مضمون — فنوقف تثبيت البرج على ZTE (تثبيت الترددات يبقى شغّال).
  get cellLockRisk(): string | undefined {
    if (this.safeCell()) return undefined;
    if (this.profile?.cellTrial) return 'تثبيت الخلية على راوترك لسا تجربة. تقدر تفتحه من: كل المزايا ← مزايا تجريبية ← تثبيت الخلية. أو استخدم تثبيت الترددات بداله.';
    return 'تثبيت البرج موقوف على راوترات ZTE — فكّه ما يشتغل بأمان على هالموديلات، وممكن يعلّق الراوتر بدون خدمة لين ضبط المصنع. استخدم تثبيت الترددات بداله.';
  }
  /** موديل انفتح له التثبيت الآمن (الموديل يتعرّف في ensure — قبلها نعتبره موقوف) */
  private safeCell(): boolean {
    return !!this.profile && (SAFE_CELL_MODELS.has(this.profile.id) || (!!this.profile.cellTrial && this.trial.on));
  }
  /** تجربة تثبيت الخلية (profile.cellTrial) — مقفولة لين العضو يشغّلها بنفسه */
  private trial: CellTrial = { on: false };
  private async loadTrial(): Promise<void> {
    if (!this.profile?.cellTrial) return;
    this.trial = await loadCellTrial(this.host, this.profile.id);
    if (this.trial.home && !HOME_CELL.has(this.host)) HOME_CELL.set(this.host, this.trial.home);
  }
  private async setTrial(on: boolean): Promise<string> {
    if (!on) {
      // ما نقفلها والراوتر مثبّت — الإرجاع على الخلية الأصلية يحتاجها
      const r = await this.get(['lte_pci_lock', 'lte_earfcn_lock', 'nr5g_cell_lock']).catch(() => null);
      if (!r || r.lte_earfcn_lock === undefined) throw noChange('ما قدرنا نقرأ حالة التثبيت من الراوتر — ما غيّرنا شي.');
      if (lteCell(r) !== 'off' || nrCell(r) !== 'off') throw noChange('الراوتر مثبّت على خلية الحين — فك التثبيت أول من شاشة الأبراج، وبعدها اقفل التجربة.');
    }
    const next = { ...this.trial, on };
    await saveCellTrial(this.host, this.profile!.id, next);
    this.trial = next;
    diag(`[zte] cell-trial ${on ? 'on' : 'off'}`);
    return on ? 'انفتح — ثبّت من شاشة الأبراج' : 'انقفلت التجربة';
  }
  private host = '';
  private password = '';
  /** إعدادات الراوتر الأصلية (من أول اتصال وهو نظيف) */
  private orig: Record<string, string> | null = null;

  private log(...a: unknown[]) {
    if (__DEV__) console.log('[zte]', ...a);
  }

  private base() {
    const h = this.host.replace(/\/+$/, '');
    return h.startsWith('http') ? h : 'http://' + h;
  }

  private headers(extra: Record<string, string> = {}) {
    return {
      Referer: this.base() + '/index.html',
      'X-Requested-With': 'XMLHttpRequest',
      ...extra,
    };
  }

  /** قراءة حقول — لازم multi_data=1 لما تكون أكثر من حقل */
  private async get(fields: string[]): Promise<Record<string, string>> {
    const multi = fields.length > 1 ? '&multi_data=1' : '';
    const url = this.base() + '/goform/goform_get_cmd_process?isTest=false' + multi +
      '&cmd=' + encodeURIComponent(fields.join(',')) + '&_=' + Date.now();
    const res = await http(url, { headers: this.headers() });
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      const out: Record<string, string> = {};
      for (const k of Object.keys(j)) {
        const v = j[k];
        out[k] = typeof v === 'string' ? v : JSON.stringify(v);
      }
      return out;
    } catch {
      const e = new Error('رد غير مفهوم من الراوتر');
      (e as any).html = /^\s*<(!doctype|html)/i.test(text);
      throw e;
    }
  }

  /**
   * جهاز ثاني على نفس العنوان؟ (MU5001، cell-1226-215256): الراوتر أعاد التشغيل والآيفون مسك واي فاي ثاني على
   * 192.168.0.1 ← كل طلب goform يرجّع صفحة HTML. حتى رقم النسخة (ينقرا بدون دخول) صفحة = مو راوتر ZTE.
   */
  private async otherDevice(): Promise<Error | null> {
    try { await this.get(['wa_inner_version']); return null; } catch (e) {
      if (!(e as any)?.html) return null;
      const x = new Error('الراوتر ما رد — غالباً جوالك انتقل لواي فاي ثاني. ارجع لواي فاي راوترك وجرّب.');
      (x as any).foreign = true;
      return x;
    }
  }

  private async getRaw(field: string): Promise<Record<string, unknown> | null> {
    const url = this.base() + '/goform/goform_get_cmd_process?isTest=false&cmd=' +
      encodeURIComponent(field) + '&_=' + Date.now();
    const res = await http(url, { headers: this.headers() });
    try {
      const parsed: unknown = JSON.parse(await res.text());
      // نتحقق أنه كائن فعلاً — الراوتر قد يرسل مصفوفة أو قيمة واحدة
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * مرشحو صيغة AD — من الأكثر شيوعاً للأقل. كلها موثقة من فيرمويرات ZTE،
   * مو brute-force. نجربها مرة وحدة ثم نحفظ الناجحة.
   */
  private static readonly AD_FORMULAS = ['wa+cr', 'sha:wa+cr', 'sha:wa+cr.lo', 'sha:wa', 'wa', 'wa+cr+web', 'wa+web', 'concat'] as const;
  private adFormula: string | null = null;

  private async computeAd(formula: string): Promise<string | undefined> {
    try {
      const v = await this.get(['wa_inner_version', 'cr_version', 'web_version']);
      const rd = (await this.get(['RD'])).RD;
      if (!rd) return undefined;
      const wa = v.wa_inner_version ?? '';
      const cr = v.cr_version ?? '';
      const web = v.web_version ?? '';
      switch (formula) {
        case 'wa+cr': return md5Hex(md5Hex(wa + cr) + rd);
        case 'wa': return md5Hex(md5Hex(wa) + rd);
        case 'wa+cr+web': return md5Hex(md5Hex(wa + cr + web) + rd);
        case 'wa+web': return md5Hex(md5Hex(wa + web) + rd);
        case 'concat': return md5Hex(wa + cr + rd);
        // فيرموير ZTE الأحدث (MC801A/MC888/MC889/G5…): نفس الفكرة بس SHA256 (service.js: cookWithRequest)
        case 'sha:wa+cr': return sha256Upper(sha256Upper(wa + cr) + rd);
        case 'sha:wa+cr.lo': return sha256Hex(sha256Hex(wa + cr) + rd);
        case 'sha:wa': return sha256Upper(sha256Upper(wa) + rd);
        default: return undefined;
      }
    } catch {
      return undefined;
    }
  }

  private async signAd(): Promise<string | undefined> {
    if (!this.adFormula && !AD_LEARNED.has(this.host)) {
      const saved = await loadAdFormula(this.host);
      if (saved) AD_LEARNED.set(this.host, saved);
    }
    const pin = this.profile?.pinned;
    if (pin) return this.computeAd(pin.ad);
    return this.computeAd(this.adFormula ?? AD_LEARNED.get(this.host) ?? 'wa+cr');
  }

  /**
   * الأمر انرفض ({"result":"failure"}) — غالباً صيغة AD غلط (تقرير MC801A: الدخول نجح وكل أمر فيه AD انرفض،
   * حتى LOGOUT). نجرّب الصيغ الثانية على نفس الأمر، والناجحة نحفظها للراوتر. الأمر المرفوض ما يغيّر شي.
   */
  private async retryWithOtherAd(body: Record<string, string>): Promise<string | null> {
    const cur = this.adFormula ?? AD_LEARNED.get(this.host) ?? 'wa+cr';
    for (const f of ZteDriver.AD_FORMULAS) {
      if (f === cur) continue;
      this.adFormula = f;
      const out = await this.post(body);
      if (/success/i.test(out)) { AD_LEARNED.set(this.host, f); await saveAdFormula(this.host, f); this.log('AD formula →', f); return out; }
    }
    this.adFormula = cur;
    return null;
  }

  /**
   * موديل كتابته ما انثبتت (U30 Pro): نوقف قبل أي أمر تغيير — هنا في post نفسه، عشان يمسك كل المسارات
   * (act، إعادة التشغيل، دخول المطوّر، الرسائل…) مو act بس. المسموح: الدخول والخروج (مجرّبة في السجل).
   */
  private async assertWritable(goformId: string): Promise<void> {
    if (WRITE_ALLOWED_WHEN_UNVERIFIED.has(goformId)) return;
    const prof = await this.identify();
    if (!prof?.writeUnverified) return;
    if (prof.writeAllow?.includes(goformId)) return;
    const e = noChange(prof.blockMsg ?? `راوترك (${this.profile?.label ?? 'ZTE'}) نقرأ منه كل شي، بس أوامر التغيير فيه بصيغة خاصة لسا نضيفها — ما غيّرنا أي شي. أرسل «جهاز جديد» من الصفحة الرئيسية عشان نضيفها أسرع.`);
    (e as any).unsupported = true;
    throw e;
  }
  private async post(body: Record<string, string>): Promise<string> {
    await this.assertWritable(body.goformId);
    const extra: Record<string, string> = {};
    if (body.goformId !== 'LOGIN' && body.goformId !== 'SET_WEB_LANGUAGE') {
      const ad = await this.signAd();
      if (ad) extra.AD = ad;
    }
    const form = Object.entries({ isTest: 'false', ...body, ...extra })
      .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    const res = await http(this.base() + '/goform/goform_set_cmd_process', {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/x-www-form-urlencoded' }),
      body: form,
    });
    return await res.text();
  }

  async detect(host: string): Promise<boolean> {
    this.host = host;
    try {
      const r = await this.get(['wa_inner_version']);
      return !!r.wa_inner_version;
    } catch {
      return false;
    }
  }

  /** ZTE ما يستخدم اسم مستخدم — كلمة المرور فقط */
  /**
   * دخول واحد بنفس الوقت: كانت كل شاشة/قراءة شغالة تشوف «الجلسة راحت» وتسجّل دخول لحالها —
   * ٩ محاولات (وكل وحدة LOGOUT) خلال ثانية → الراوتر يقفل الدخول ٥ دقايق.
   */
  private loginP: Promise<void> | null = null;
  login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (this.loginP && !opts?.lastTry && !opts?.fresh) return this.loginP;
    // جلسة جديدة = مفتاح تشفير U30 جديد (الصفحة تفاوضه بعد كل دخول)
    this.loginP = this.loginOnce(host, username, password, !!opts?.lastTry, !!opts?.fresh).then(() => { this.u30Key = ''; }).finally(() => {
      // نخلي النتيجة صالحة ثانيتين — الطلبات اللي وصلت متأخرة ما تفتح دخول جديد
      setTimeout(() => { this.loginP = null; }, 2000);
    });
    return this.loginP;
  }

  /** قيم كلمة المرور المحتملة حسب صيغة الفيرموير (من service.js) */
  private loginCandidates(password: string, ld: string, rd: string): Array<{ name: string; val: string }> {
    const candidates: Array<{ name: string; val: string }> = [];
    const s1u = sha256Upper(password);  // sha256(pw) upper-hex
    const s1l = sha256Hex(password);    // sha256(pw) lower-hex

    // حالة "2": sha256(sha256(pw) + LD) — الأكثر شيوعاً في MU5001
    if (ld) {
      candidates.push({ name: 'sha2(sha2(pw)+LD)', val: sha256Upper(s1u + ld) });
      candidates.push({ name: 'sha2(sha2(pw)+LD.up)', val: sha256Upper(s1u + ld.toUpperCase()) });
      candidates.push({ name: 'sha2(sha2L+LD)', val: sha256Hex(s1l + ld) });
      candidates.push({ name: 'sha2(pw+LD)', val: sha256Upper(password + ld) });
      candidates.push({ name: 'sha2(pw+LD.up)', val: sha256Upper(password + ld.toUpperCase()) });
    }
    candidates.push({ name: 'sha2(pw).up', val: s1u });
    candidates.push({ name: 'sha2(pw).lo', val: s1l });

    // حالة "1": sha256(base64(pw))
    try {
      const b64 = btoa(password);
      candidates.push({ name: 'sha2(b64).up', val: sha256Upper(b64) });
      candidates.push({ name: 'sha2(b64).lo', val: sha256Hex(b64) });
    } catch {}

    // حالة "0": base64(pw)
    try { candidates.push({ name: 'b64(pw)', val: btoa(password) }); } catch {}
    // PASSWORD_ENCODE: false — الكلمة كما هي (ما ننجرّبها إلا لو صفحة الراوتر قالت كذا — orderByHint)
    candidates.push({ name: 'plain', val: password });

    // ═══ احتياطي MD5 ═══
    if (rd) candidates.push({ name: 'md5(md5(pw)+RD)', val: md5Hex(md5Hex(password) + rd) });
    candidates.push({ name: 'md5(md5(pw))', val: md5Hex(md5Hex(password)) });

    return candidates;
  }

  /**
   * «دخول المطوّر» (DEVELOPER_OPTION_LOGIN) — بعض فيرموير ZTE الأحدث (MC888/MC889 وغيرها)
   * يرفض تثبيت الترددات إلا بجلسة مطوّر فوق جلسة الأدمن (مرجع: zte-advanced-router-panel، MIT).
   * محاولة وحدة بس بالجلسة، وبالصيغة اللي نجح فيها الدخول، وما نجرّب لو باقي أقل من ٣ محاولات.
   */
  private devTried = false;
  private devOk = false;
  private async devLogin(): Promise<boolean> {
    if (this.devTried) return this.devOk;
    this.devTried = true;
    const known = GOOD_FORMULA.get(this.host) ?? await loadFormula(this.host);
    if (!known || !this.password) return false;
    const left = await this.attemptsLeft();
    if (left !== undefined && left < 3) return false;
    try {
      const v = await this.get(['LD', 'RD']);
      const c = this.loginCandidates(this.password, v.LD || '', v.RD || '').find(x => x.name === known);
      if (!c) return false;
      const out = await this.post({ goformId: 'DEVELOPER_OPTION_LOGIN', password: c.val });
      this.log('dev-login →', out.slice(0, 80));
      this.devOk = /"result"\s*:\s*"?(0|success)"?/i.test(out);
    } catch { this.devOk = false; }
    return this.devOk;
  }

  /** 5G: NSA (مع 4G) ولا SA — لازم لأمر WAN_PERFORM_NR5G_SANSA_BAND_LOCK */
  private async nrType(): Promise<'0' | '1'> {
    try {
      const r = await this.get(['network_type']);
      return /^SA$/i.test((r.network_type || '').trim()) ? '0' : '1';
    } catch { return '1'; }
  }

  /** صيغة الدخول من /js/config/config.js (loginHint.ts) — مرة لكل راوتر، null لو ما عرفنا */
  private hintCache = new Map<string, ZteHint>();
  private async pageHint(): Promise<ZteHint> {
    if (this.hintCache.has(this.host)) return this.hintCache.get(this.host) ?? null;
    let h: ZteHint = null;
    try {
      const r = await http(`${this.base()}/js/config/config.js`, { headers: this.headers() }, 6000);
      if (r.ok) h = zteLoginHint(await r.text());
    } catch {}
    this.hintCache.set(this.host, h);
    return h;
  }

  /** اسم المستخدم — للصفحات اللي تطلبه بس (LOGIN_MULTI_USER). إعادة الدخول الداخلية ترسله فاضي ← نستخدم المحفوظ */
  private username = '';
  /** راوترات صفحتها تدخل بـ LOGIN_MULTI_USER — نفحص service.js مرة وحدة، وبس لو LOGIN رد failure (مو رقم) */
  private multiCache = new Map<string, boolean>();
  private async pageMultiUser(): Promise<boolean> {
    const c = this.multiCache.get(this.host);
    if (c !== undefined) return c;
    try {
      const r = await http(`${this.base()}/js/service.js`, { headers: this.headers() }, 10000);
      if (!r.ok) return false;
      const yes = zteMultiUserPage(await r.text());
      this.multiCache.set(this.host, yes);
      return yes;
    } catch { return false; }
  }

  /**
   * دخول باسم مستخدم — نفس دالة الدخول في صفحة الراوتر: LOGIN_MULTI_USER {user, password: صيغة config.js} + توقيع AD
   * (الصفحة تستثني LOGIN وSET_WEB_LANGUAGE بس من AD). محاولة وحدة بصيغة الصفحة: الرفض بعدها = الاسم أو الكلمة.
   */
  private async loginMulti(host: string, password: string, lastTry: boolean, cmd: 'LOGIN_MULTI_USER' | 'LOGIN' = 'LOGIN_MULTI_USER'): Promise<void> {
    const user = this.username || 'admin';
    // البصمة فيها الاسم: لو صحّح الاسم بنفس الكلمة ما نعتبرها «مرفوضة قبل»
    const fp = sha256Hex('bandly:' + user + '\n' + password);
    const left = await this.attemptsLeft();
    if (!lastTry && (await isBadPassword(host, fp) || (left !== undefined && left < 2))) {
      const err = new Error('اسم المستخدم أو كلمة المرور رفضها الراوتر قبل — ما جرّبنا مرة ثانية عشان ما نقفل الدخول. تأكد من الاثنين من ملصق الراوتر.');
      (err as any).code = 'LAST_TRY';
      (err as any).left = left;
      throw err;
    }
    const hint = await this.pageHint();
    const name = hint?.names[0] ?? 'sha2(sha2(pw)+LD)';
    const v = await this.get(['LD']).catch(() => null);
    if (!v || (/LD/.test(name) && !v.LD)) {
      throw new Error('تعذر الاتصال بالراوتر وقت الدخول (ما رد على طلب الرمز) — ما جرّبنا كلمة المرور عشان ما تنحرق محاولات. تأكد إنك على شبكته وجرّب بعد شوي.');
    }
    const c = this.loginCandidates(password, v.LD || '', '').find(x => x.name === name)!;
    // LOGIN باسم (MC7010): الحقل username، والصفحة ما توقّعه بـ AD
    const out = await this.post(cmd === 'LOGIN' ? { goformId: cmd, username: user, password: c.val } : { goformId: cmd, user, password: c.val });
    const res = out.match(/"result"\s*:\s*"?([\w-]+)"?/)?.[1] ?? '';
    diag(`[zte] ${cmd} باسم مستخدم → ${res || 'رد غير مفهوم'}`);
    if (res === '0' || res === '4' || /^success$/i.test(res)) {
      GOOD_FORMULA.set(host, name);
      await saveFormula(host, name);
      await markBadPassword(host, null);
      await new Promise(r => setTimeout(r, 400));
      return;
    }
    if (res === '2' || res === '5') throw new Error('الراوتر فيه مستخدم ثاني داخل حالياً. اقفل صفحته من أي متصفح وانتظر دقيقة.');
    const lock = await this.lockState();
    if (lock) throw new Error(lock);
    // 1/3 = الاسم أو الكلمة. «failure» = الأمر نفسه ما انقبل ← ما نحكم على الكلمة
    if (res === '1' || res === '3') {
      await markBadPassword(host, fp);
      throw new Error('اسم المستخدم أو كلمة المرور غلط. راوترك يطلب الاثنين — اكتبهم زي ما هم في الملصق بالضبط (الحرف الكبير يفرق).');
    }
    throw new Error('الراوتر ما قبل طلب الدخول — جرّب بعد شوي، ولو تكرر اضغط «أرسل الخطأ للمطوّر».');
  }

  private async loginOnce(host: string, username: string, password: string, lastTry = false, fresh = false): Promise<void> {
    this.host = host;
    this.password = password;
    if (username.trim()) this.username = username.trim();

    // ═══ لو جلستنا شغالة أصلاً ما نصرف أي محاولة ═══
    // إلا لو المستخدم كتب الكلمة بنفسه (fresh): وقتها «داخل» ما تثبت إن الكلمة صح — لازم نجرّبها
    // ولا إذا الراوتر يقول «داخل» وهو ما يعطينا شي (الكوكيز راحت مع قفل التطبيق) — نكمّل دخول حقيقي
    let ghost = false;
    const inside = !fresh && !lastTry ? await this.verifyLogin() : false;
    // الراوتر نفسه ما رد (يعيد التشغيل / الواي فاي انقطع) ← نوقف هنا. قبل كنا نكمّل: قفل؟ خروج، خروج، LD… وكل طلب
    // ينتظر مهلته ٨ث ← ٥٥ث ضايعة والراوتر رجع من زمان (nsacombo-1226-161245، وشكوى عضو ٢٦ ديسمبر «ننتظر إعادة التشغيل»)
    if (!inside && !fresh && !lastTry && this.unreachable) throw this.unreachable;
    if (inside) {
      ghost = !!password && await this.isGhost();
      if (!ghost) { this.log('login: already ok'); return; }
      GHOST_AT.set(host, Date.now());
      diag('[zte] loginfo=ok بس القراءات فاضية ← دخول من جديد');
    }

    // ═══ هل الراوتر قافل الدخول بسبب محاولات غلط؟ ═══
    const lockMsg = await this.lockState();
    if (lockMsg) throw new Error(lockMsg);

    // ═══ نفس الكلمة انرفضت قبل؟ ما نحرق محاولة ثانية عليها (إلا لو المستخدم طلب بنفسه) ═══
    const fp = sha256Hex('bandly:' + password);
    if (!lastTry && await isBadPassword(host, fp)) {
      const left = await this.attemptsLeft();
      const err = new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما نقفل الدخول. حدّثها من إعدادات الراوتر، أو جرّبها بنفسك لو متأكد منها.');
      (err as any).code = 'LAST_TRY';
      (err as any).left = left;
      throw err;
    }

    // ═══ نفكّ أي جلسة عالقة أول (MU5001 يقبل مستخدم واحد فقط) ═══
    try { await this.post({ goformId: 'LOGOUT' }); } catch {}
    try { await this.post({ goformId: 'GOFORM_LOGOUT' }); } catch {}
    await new Promise(r => setTimeout(r, 800));

    // ═══ اجلب LD و RD طازج ═══
    let ld = '';
    let rd = '';
    // طلب LD فشل (مهلة/انقطاع) ≠ «الراوتر ما عنده LD». قبل كنا نكمّل بدون LD ونرش الصيغ اللي بدونه ←
    // MC888 (تقرير control ٢٩ نوفمبر ٩:٣١ م): LD انتهت مهلته ← ٤ محاولات LOGIN كلها result=3 ← باقي وحدة قبل القفل.
    let ldFailed = false;
    for (let i = 0; i < 2; i++) {
      try {
        const vals = await this.get(['LD', 'RD']);
        ld = vals.LD || '';
        rd = vals.RD || '';
        ldFailed = false;
        break;
      } catch {
        ldFailed = true;
        if (i === 0) await new Promise(r => setTimeout(r, 1500));
      }
    }
    if (this.multiCache.get(host) || (await this.identify())?.multiUser) return this.loginMulti(host, password, lastTry);
    if (this.profile?.loginUser) return this.loginMulti(host, password, lastTry, 'LOGIN');
    this.log('login: LD=' + (ld ? ld.slice(0, 12) + '..' : ldFailed ? '✗ ما رد' : '∅'),
             'RD=' + (rd ? rd.slice(0, 12) + '..' : '∅'));
    const knownFormula = GOOD_FORMULA.get(host) ?? await loadFormula(host);
    if (ldFailed || (!ld && knownFormula && /LD/.test(knownFormula))) {
      throw new Error('تعذر الاتصال بالراوتر وقت الدخول (ما رد على طلب الرمز) — ما جرّبنا كلمة المرور عشان ما تنحرق محاولات. تأكد إنك على شبكته وجرّب بعد شوي.');
    }

    const hint = knownFormula ? null : await this.pageHint();
    if (hint) this.log('login: صيغة الصفحة', hint.src, '←', hint.names.join(' / '));
    // «plain» تنجرّب بس لو الصفحة قالت (PASSWORD_ENCODE: false) — ولا تدخل الرش العادي
    const candidates = orderByHint(this.loginCandidates(password, ld, rd), hint)
      .filter(c => c.name !== 'plain' || hint?.names.includes('plain'));

    // service.js (دالة الدخول في صفحة ZTE نفسها): result "0" أو "4" = داخل · 1 فشل · 2 مستخدم ثاني · 3 كلمة غلط · 5 قفل.
    // VORTEX-3 M49 (MF295N، ٢١ نوفمبر) يرد "4" — كنا نحسبه فشل ونكمل باقي الصيغ لين ينقفل ← «الدخول يدور».
    const isOk = (s: string) =>
      /"result"\s*:\s*"?[04]"?\s*[,}]/.test(s) || /"result"\s*:\s*"?success"?/i.test(s);

    let sawBusy = false;

    // ═══ الصيغة اللي نجحت قبل (محفوظة على الجهاز) — لو نعرفها نجرّبها هي بس ═══
    // لو فشلت والصيغة معروفة = كلمة المرور تغيّرت (مو الصيغة) — ما نرش باقي الصيغ ونحرق المحاولات.
    const known = knownFormula;
    const list0 = known && candidates.some(c => c.name === known)
      ? candidates.filter(c => c.name === known)
      : candidates;
    // المحاولة الأخيرة (بطلب المستخدم): صيغة وحدة بس — المعروفة أو الأشهر
    const list = lastTry ? list0.slice(0, 1) : list0;
    // حماية من القفل — بس بدون ما نقفل الباب على نفسنا:
    // • أول محاولة (أو الصيغة المعروفة) تنجرّب طالما باقي ٢ أو أكثر — لو فشلت يبقى واحدة للمستخدم.
    //   (قبل: كنا نوقف عند ٢ بدون ولا محاولة، والعدّاد ما يرجع إلا بدخول ناجح ← التطبيق ما يدخل أبداً)
    // • باقي الصيغ (رش) بس لو باقي ٣ أو أكثر.
    // بعض الفيرموير ما يقول كم باقي — وقتها ما نتعدى ٣ محاولات فاشلة
    let blindFails = 0;
    let dropped = 0;

    for (const [idx, c] of list.entries()) {
      const leftNow = await this.attemptsLeft();
      // lastTry: الراوتر مو مقفول (تأكدنا فوق) والمستخدم وافق ← نجرّب حتى لو باقي وحدة
      const minLeft = lastTry ? 0 : known || idx === 0 ? 2 : 3;
      if (leftNow !== undefined && leftNow < minLeft) {
        const lock = await this.lockState();
        if (lock) throw new Error(lock);
        // العدّاد ما يرجع إلا بدخول ناجح أو بعد قفل — فلو وقفنا هنا للأبد، الحل الوحيد كان ضبط المصنع.
        // الشاشة تعرض للمستخدم خيار «المحاولة الأخيرة» (lastTry) بدل كذا.
        const err = new Error(`باقي ${leftNow} ${leftNow === 1 ? 'محاولة وحدة' : 'محاولات'} قبل ما يقفل الراوتر الدخول — ما جرّبنا عشان ما نقفله عليك. تأكد من كلمة المرور وجرّب «المحاولة الأخيرة».`);
        (err as any).code = 'LAST_TRY';
        (err as any).left = leftNow;
        throw err;
      }
      if (leftNow === undefined && blindFails >= 3) break;
      let out = '';
      try {
        out = await this.post({ goformId: 'LOGIN', password: c.val });
      } catch (e) {
        this.log('login:', c.name, 'THREW', (e as any)?.message ?? String(e));
        // انقطع مرتين ورا بعض = الراوتر/الاتصال راح، مو الصيغة ← ما نكمّل باقي الصيغ عليه (MC7010: ١١ طلب على صفحة واقفة)
        if (++dropped >= 2) throw new Error('الراوتر قطع الاتصال وقت الدخول، فما قدرنا نتأكد من الكلمة. انتظر دقيقة وتأكد إنك على شبكته، وجرّب. لو تكرر اضغط «أرسل الخطأ للمطوّر».');
        continue;
      }
      dropped = 0;
      this.log('login:', c.name, '→', out.slice(0, 120));

      // ✅ نجاح صريح — نرجع فوراً بدون انتظار verifyLogin
      if (isOk(out)) {
        this.log('login: ✓ ✓ ✓ نجح بـ', c.name);
        GOOD_FORMULA.set(host, c.name);
        await saveFormula(host, c.name);
        await markBadPassword(host, null);
        await new Promise(r => setTimeout(r, 400));
        if (ghost && await this.protectedEmpty()) { GHOST_BLIND.add(host); diag('[zte] القراءات فاضية حتى بعد الدخول'); }
        return;
      }
      // رد «failure» بدل رقم = الراوتر ما يعرف أمر LOGIN (ما نقص العدّاد) ← نشوف صفحته: دخول باسم مستخدم؟
      if (/"result"\s*:\s*"failure"/i.test(out) && await this.pageMultiUser()) return this.loginMulti(host, password, lastTry);
      // 2 = duplicateUser (مستخدم آخر داخل) — نتذكره ونكمل
      if (/"result"\s*:\s*"?2"?/.test(out)) { sawBusy = true; continue; }
      // 5 = الدخول مقفول مؤقتاً — الكلمة ما انجرّبت أصلاً: ما نحسبها غلط ولا نجرّب صيغ ثانية
      if (/"result"\s*:\s*"?5"?\s*[,}]/.test(out)) {
        const secs = parseInt((await this.get(['login_lock_time']).catch(() => ({} as Record<string, string>))).login_lock_time ?? '', 10);
        LOGIN_LOCK_UNTIL.set(host, Date.now() + (secs > 0 && secs <= 3600 ? secs : 300) * 1000);
        diag(`[zte] الدخول مقفول (result=5) · باقي ${Number.isFinite(secs) ? secs : '؟'}ث`);
        throw new Error(lockText(secs > 0 ? secs : 300));
      }
      // الصيغة الأكيدة ورد مو 1/3 (صفحة خطأ، failure، رد فاضي) ← الراوتر ما حكم على الكلمة، ما نوسمها
      if (((known && c.name === known) || lastTry) && !/"result"\s*:\s*"?[13]"?\s*[,}]/.test(out)) {
        diag(`[zte] LOGIN رد غير متوقع: ${out.replace(/\s+/g, ' ').slice(0, 60)}`);
        throw new Error('الراوتر ما قبل طلب الدخول — جرّب بعد شوي، ولو تكرر اضغط «أرسل الخطأ للمطوّر».');
      }
      blindFails++;
      // انرفضت بالصيغة الأكيدة (المعروفة، أو المحاولة الأخيرة) = الكلمة نفسها غلط ← نتذكرها
      if ((known && c.name === known) || lastTry) await markBadPassword(host, fp);
      if (lastTry) {
        const lock = await this.lockState();
        throw new Error(lock
          ? `كلمة المرور غلط، والراوتر قفل الدخول مؤقتاً. ${lock.replace(/^.*?—\s*/, '')} — بعدها يرجع طبيعي (ما يحتاج ضبط مصنع). تأكد من الكلمة قبل.`
          : 'كلمة المرور غلط. تأكد منها (الملصق تحت الراوتر أو اللي غيّرتها أنت) وجرّب بعد شوي.');
      }
      // الصيغة المعروفة فشلت ← الكلمة نفسها تغيّرت
      if (known && c.name === known) {
        throw new Error('تعذّر تسجيل الدخول — كلمة المرور غلط (غالباً تغيّرت أو الراوتر انضبط مصنع). تأكد منها من الإعدادات.');
      }
    }

    if (sawBusy) {
      throw new Error('الراوتر فيه مستخدم ثاني داخل حالياً. اقفل صفحته من أي متصفح وانتظر دقيقة.');
    }
    throw new Error('تعذّر تسجيل الدخول للراوتر — تأكد إن جوالك على شبكة الراوتر وإن كلمة المرور صحيحة، وبعدها اضغط إعادة المحاولة');
  }

  /** كم محاولة باقية قبل ما يقفل الراوتر الدخول (لو الفيرموير يرجعها) */
  private async attemptsLeft(): Promise<number | undefined> {
    try {
      const r = await this.get(['psw_fail_num_str']);
      const n = parseInt(r.psw_fail_num_str ?? '', 10);
      return Number.isFinite(n) ? n : undefined;
    } catch { return undefined; }
  }

  /** لو الراوتر قافل الدخول مؤقتاً نرجع رسالة واضحة بالوقت الباقي */
  private async lockState(): Promise<string | null> {
    try {
      const r = await this.get(['psw_fail_num_str', 'login_lock_time']);
      const left = parseInt(r.psw_fail_num_str ?? '', 10);
      const secs = parseInt(r.login_lock_time ?? '', 10);
      if (left === 0 && Number.isFinite(secs) && secs > 0) return lockText(secs);
      // رد «5» قبل شوي: مقفول حتى لو العدّاد مو صفر — لين ينفتح (‎-1) أو تخلص المدة (موديلات تثبّت الرقم على ٣٠٠ دايماً)
      const until = LOGIN_LOCK_UNTIL.get(this.host) ?? 0;
      const rest = Math.ceil((until - Date.now()) / 1000);
      if (rest > 0 && !(secs <= 0)) return lockText(rest);
      LOGIN_LOCK_UNTIL.delete(this.host);
    } catch {}
    return null;
  }

  /** يفكّ الجلسة العالقة في الفيرموير اللي يسمح بمستخدم واحد */
  private async freeSession(): Promise<void> {
    try { await this.post({ goformId: 'LOGOUT' }); } catch {}
    try { await this.post({ goformId: 'GOFORM_LOGOUT' }); } catch {}
    try { await this.get(['loginfo']); } catch {}
    await new Promise(r => setTimeout(r, 1500));
  }

  /**
   * فحص الجلسة: الراوتر يرجع loginfo = "ok" فقط لو جلستنا هي المسيطرة.
   * أي شي ثاني (فاضي، logout) = غير مسجّل.
   */
  private unreachable: Error | null = null;
  private async verifyLogin(): Promise<boolean> {
    this.unreachable = null;
    try {
      const r = await this.get(['loginfo']);
      const li = r.loginfo;
      this.log('verifyLogin: loginfo =', JSON.stringify(li ?? ''));
      return li === 'ok';
    } catch (e) {
      this.log('verifyLogin: error', (e as any)?.message ?? String(e));
      if (/الراوتر ما رد|تعذر الاتصال بالراوتر/.test(String((e as any)?.message ?? e))) this.unreachable = e as Error;
      else if ((e as any)?.html) this.unreachable = await this.otherDevice();
      return false;
    }
  }

  /** كل الحقول المحمية فاضية؟ (الطلب فشل أو المودم لسا يقلع = لا) */
  private async protectedEmpty(): Promise<boolean> {
    try {
      const r = await this.get([...GHOST_FIELDS, 'modem_main_state']);
      if (r.modem_main_state && r.modem_main_state !== 'modem_init_complete') return false;
      return GHOST_FIELDS.every(k => !r[k]);
    } catch { return false; }
  }

  /**
   * «جلسة وهمية»: loginfo = "ok" والقراءات كلها فاضية (MC801A آيفون، ٢٦ ديسمبر — فيديو عضو + nsacombo-1226-161245).
   * بعد قفل التطبيق تروح الكوكيز والراوتر لسا يقول «داخل» ← كنا نتخطى الدخول فيطلع «متصل، بس ما عطانا قراءة»
   * والعضو يحذف الراوتر ويضيفه من جديد كل مرة (الإضافة تسوي دخول حقيقي).
   */
  private async isGhost(): Promise<boolean> {
    if (GHOST_BLIND.has(this.host) || Date.now() - (GHOST_AT.get(this.host) ?? 0) < 60_000) return false;
    if (await this.isU30()) return false;   // أسماء حقوله غير
    return this.protectedEmpty();
  }

  /**
   * opts.noAdCycle: أمر رفضه ممكن يكون «الراوتر ما يسمح بهالأمر بالذات» مو توقيع غلط (DISCONNECT_NETWORK في MC801A
   * العادي — ملف FULL ٣١ أكتوبر: نفس توقيع الصفحة md5(md5(wa+cr)+RD) بالضبط، والرفض بس على قطع الاتصال).
   * ما ندوّر الصيغ عليه وما نعلّم الراوتر «يرفض كل الأوامر» بسببه — الأوامر الثانية تكمل عادي.
   */
  private async act(body: Record<string, string>, opts?: { noAdCycle?: boolean; once?: boolean }): Promise<string> {
    let out = await this.post(body);
    this.log('write', body.goformId, '→', classifyZteWrite(out));
    // once: الراوتر ممكن يرد «failure» وهو يطبّق (setAccessPointInfo) — اللي ناداه يتأكد بالقراءة قبل أي إعادة
    if (opts?.once) return out;
    if (/success/i.test(out) || !this.password) return out;
    try { await this.login(this.host, '', this.password); } catch {}
    out = await this.post(body);
    if (/success/i.test(out)) return out;
    // نفس الرفض بعد الدخول = غالباً صيغة AD (مرة وحدة لكل راوتر — بعدها نعرف الصح)
    const prof = await this.identify();
    // صيغ التوقيع أول — حتى لأجهزة G5 (٣٠ أكتوبر، MC801A Pro عند حسن: صفحة G5 بس تكتب goform بـ sha:wa+cr،
    // و /ubus/ = 404). قبل كان فحص G5 يجي قبلها فما توصل الصيغة الصحيحة أبداً ← «هالخاصية لسا ما تشتغل».
    const failedCmds = AD_FAILED_CMDS.get(this.host) ?? new Set<string>();
    if (!opts?.noAdCycle && !this.adTried.has(body.goformId) && !failedCmds.has(body.goformId) && !prof?.pinned && !AD_ALL_FAILED.has(this.host)) {
      this.adTried.add(body.goformId);
      const alt = await this.retryWithOtherAd(body);
      if (alt) return alt;
      failedCmds.add(body.goformId);
      AD_FAILED_CMDS.set(this.host, failedCmds);
      if (failedCmds.size >= 2) { AD_ALL_FAILED.add(this.host); this.log('AD: all formulas rejected on 2+ commands'); }
      else this.log('AD: all formulas rejected for', body.goformId, '— command-specific for now');
    }
    // رسالة G5 بس لو الراوتر فعلاً فيه ubus (الكتابة هناك) — غير كذا نرجّع رد الراوتر الحقيقي
    if (prof?.write === 'ubus' && await this.ngWriter()) throw this.g5Error();
    return out;
  }
  /** الأوامر اللي جرّبنا عليها صيغ التوقيع (مرة لكل أمر) */
  private adTried = new Set<string>();
  /** أجهزة G5: الصفحة تقرا بالطريقة القديمة (goform) بس ترفض أي تغيير فيها — تقرير MC801A: ٨ صيغ توقيع كلها انرفضت */
  private g5Error(): Error {
    const e = new Error('هالخاصية لسا ما تشتغل على راوترك (من عائلة ZTE G5 — التغيير فيه بطريقة ثانية). الترددات ووضع الشبكة وإعادة التشغيل شغالة.');
    (e as any).unsupported = true;
    return e;
  }
  /** قبل أوامر ما لها بديل ubus: نوقف على طول بدل ما نجرّب ونفشل */
  private async g5Guard(_what: string): Promise<void> {
    if ((await this.identify())?.write === 'ubus' && !(await this.ngWriter())) return; // ما فيه ubus أصلاً ← نجرّب الطريقة العادية
    if ((await this.identify())?.write === 'ubus') throw this.g5Error();
  }

  private rejected(what: string, out: string): Error {
    const raw = (out || '').replace(/\s+/g, ' ').slice(0, 80);
    if (AD_ALL_FAILED.has(this.host)) {
      return new Error(`الراوتر رفض ${what} — راوترك يرفض كل أوامر التغيير من التطبيق (القراءة شغالة). نشتغل على دعم موديلك، أرسل تقرير من «الدعم» لو ما أرسلت (${raw || 'بدون رد'})`);
    }
    return new Error(`الراوتر رفض ${what}. لو صفحة الراوتر مفتوحة في متصفح، سكّرها وجرّب (${raw || 'بدون رد'})`);
  }

  async logout(): Promise<void> {
    try { await this.post({ goformId: 'LOGOUT' }); } catch {}
    this.password = '';
  }

  private async ensure(): Promise<void> {
    if (this.loginP) { await this.loginP.catch(() => {}); }
    // الموديل (بدون دخول، مرة وحدة) — cellLockRisk يعتمد عليه
    if (!this.profile && this.host) await this.identify().catch(() => null);
    await this.loadTrial();
    // DNS: MU5001 وعلى جوال المطوّر بس (devLab) — غيره ما تظهر الشاشة أصلاً
    if (devLab.zteDns && this.profile?.id === 'mu5001') { this.getDns = () => this.zteGetDns(); this.setDns = c => this.zteSetDns(c); }
    else { this.getDns = undefined; this.setDns = undefined; }
    // إيقاف جهاز (قائمة الواي فاي السوداء): MU5001 بس — من كود صفحته (wifi/mac_filter.js)
    if (this.profile?.id === 'mu5001') { this.blockDevice = (m, b, n) => this.zteBlock(m, b, n); this.getBlockedDevices = () => this.zteBlocked(); }
    else if (this.profile?.g5cPage) {
      this.blockDevice = async (m, b, n) => { await this.ensure(); await g5cBlock(this.io(), () => this.getDevices(), m, b, n); };
      this.getBlockedDevices = async () => { await this.ensure(); return (await g5cBlocked(this.io())).map(x => ({ mac: x.mac, name: x.name || undefined, blocked: true })); };
    }
    else { this.blockDevice = undefined; this.getBlockedDevices = undefined; }
    if (await this.verifyLogin()) return;
    if (this.password) await this.login(this.host, '', this.password);
  }

  /** قراءة أي حقول بعد تسجيل الدخول — للفحص العميق */
  async rawFields(fields: string[]): Promise<Record<string, string>> {
    await this.ensure();
    return await this.get(fields);
  }

  /** U30: رد صفحة «معلومات الشبكة» الخام — أول مرة (وكل ما تغيّر نوع الشبكة) ينكتب في التقرير */
  private u30NetSeen = '';
  private async u30Net(): Promise<Record<string, string> | null> {
    if (!(await this.isU30())) return null;
    const r = await this.get(U30_NET_FIELDS);
    const k = (r.network_type || '') + (u30Signal(r) ? '+' : '-');
    if (k !== this.u30NetSeen) { this.u30NetSeen = k; diag(`[zte] u30 network_information: ${u30NetBrief(r) || 'فاضي'}`); }
    return r;
  }

  async getBattery(): Promise<BatteryInfo | null> {
    await this.ensure();
    if (!(await this.isU30())) return null;
    return u30Battery(await this.get(['battery_vol_percent', 'battery_charging']));
  }

  async getSignal(): Promise<Signal> {
    await this.ensure();
    const un = await this.u30Net();
    const us = un && u30Signal(un);
    if (us) return us;
    const read = () => this.get([
      'network_type', 'lte_band', 'wan_active_band', 'lte_pci', 'cell_id',
      'lte_rsrp', 'rsrp', 'lte_rsrq', 'rsrq', 'lte_snr', 'rssi', 'lte_rssi',
      'wan_lte_ca', 'lte_ca_pcell_bandwidth', 'lte_ca_pcell_freq', 'wan_active_channel',
      'lte_multi_ca_scell_info', 'lte_ca_pcell_band',
      // 5G NSA (الوضع القديم)
      'Z5g_rsrp', 'Z5g_rsrq', 'Z5g_SINR', 'Z5g_dlEarfcn',
      'nr5g_pci', 'nr5g_action_band', 'nr5g_action_channel', 'nr5g_cell_id',
      // 5G SA (بدائل — MU5001 في وضع Standalone)
      'Z5g_snr', 'Z5g_CQI',
      'nr5g_rsrp', 'nr5g_rsrq', 'nr5g_sinr', 'nr5g_snr',
      'nr5g_band', 'nr5g_sa_band', 'nr_band',
      'nr5g_sa_pci', 'nr_pci', 'nr5g_cell_pci',
      'nr5g_dlEarfcn', 'nr5g_dl_earfcn', 'nr5g_sa_arfcn', 'nr5g_arfcn',
      'nr5g_sa_cell_id', 'nr_cell_id',
      'nr5g_dlbandwidth', 'nr5g_bandwidth', 'nr5g_sa_bandwidth', 'nr5g_dl_bandwidth',
      // صحة الوصلة (CQI / MCS) — أسماء مرشحة غير موثقة لكل الفيرموير؛ نعرض بس اللي يرجع بقيمة منطقية
      'lte_cqi', 'cqi', 'lte_dl_mcs', 'lte_mcs', 'dl_mcs', 'lte_ul_mcs', 'ul_mcs',
      'nr5g_cqi', 'nr_cqi', 'Z5g_dl_mcs', 'nr5g_dl_mcs', 'nr5g_mcs', 'nr_mcs',
      // MC888/MC889 (مرجع zte-advanced-router-panel): تردد 5G بوضع NSA + عرضه + قوة الإرسال
      'nr5g_action_nsa_band', 'nr5g_nsa_bandwidth', 'nr_ca_pcell_band', 'tx_power',
      // رقم المنطقة (TAC) — نفس اسم صفحة ZTE (service.js: network_lac_code) — للمسافة الحقيقية للبرج (٢٨ نوفمبر)
      'network_lac_code', 'lac_code',
    ]);
    let r = await read();
    // ولا قراءة وحدة؟ ممكن الجلسة راحت والراوتر لسا يقول «داخل» — login يفحص، ولو وهمية يدخل من جديد (دخول واحد مشترك)
    if (this.password && !GHOST_BLIND.has(this.host) && !pick(r, 'lte_rsrp', 'rsrp', 'lte_rssi', 'rssi', 'lte_pci', 'Z5g_rsrp', 'nr5g_rsrp')) {
      await this.login(this.host, '', this.password);
      r = await read();
    }
    // نأخذ أول قيمة غير فاضية من قائمة بدائل (5G SA يسمي الحقول بشكل مختلف)
    const pickAny = (...keys: string[]): string | undefined => pick(r, ...keys);
    const nrRsrpVal = pickAny('Z5g_rsrp', 'nr5g_rsrp', 'nr5g_sa_rsrp');
    const nrSinrVal = pickAny('Z5g_SINR', 'nr5g_sinr', 'nr5g_sa_sinr', 'Z5g_snr', 'nr5g_snr');
    const nrRsrqVal = pickAny('Z5g_rsrq', 'nr5g_rsrq', 'nr5g_sa_rsrq');
    const nrBandVal = pickAny('nr5g_action_band', 'nr5g_action_nsa_band', 'nr_ca_pcell_band', 'nr5g_band', 'nr5g_sa_band', 'nr_band');
    const nrPciVal = pickAny('nr5g_pci', 'nr5g_sa_pci', 'nr_pci', 'nr5g_cell_pci');
    const nrArfcnVal = pickAny('Z5g_dlEarfcn', 'nr5g_action_channel', 'nr5g_dlEarfcn', 'nr5g_dl_earfcn', 'nr5g_sa_arfcn', 'nr5g_arfcn');
    const nrCellIdVal = pickAny('nr5g_cell_id', 'nr5g_sa_cell_id', 'nr_cell_id');
    const nrBwVal = pickAny('nr5g_dlbandwidth', 'nr5g_bandwidth', 'nr5g_nsa_bandwidth', 'nr5g_sa_bandwidth', 'nr5g_dl_bandwidth');
    const nrOn = !!(nrRsrpVal || nrBandVal);
    const nsa = /ENDC|NSA/i.test(r.network_type || '');
    return {
      network: pick(r, 'network_type'),
      band: caBandString(r),
      nrAvailable: !nrOn && nsa ? 3 : undefined,
      cellId: pciDec(pick(r, 'cell_id')),
      tac: pick(r, 'network_lac_code', 'lac_code') || undefined,
      pci: hexPci(pick(r, 'lte_pci')),
      earfcn: pick(r, 'wan_active_channel', 'lte_ca_pcell_freq'),
      dlBandwidth: pick(r, 'lte_ca_pcell_bandwidth'),
      rsrp: num(pick(r, 'lte_rsrp', 'rsrp')),
      rsrq: num(pick(r, 'lte_rsrq', 'rsrq')),
      sinr: num(pick(r, 'lte_snr')),
      rssi: num(pick(r, 'lte_rssi', 'rssi')),
      nrBand: nrOn ? nrBandVal : undefined,
      nrPci: nrOn ? hexPci(nrPciVal) : undefined,
      nrArfcn: nrArfcnVal,
      nrDlBandwidth: nrBwVal,
      nrRsrp: num(nrRsrpVal),
      nrRsrq: num(nrRsrqVal),
      nrSinr: num(nrSinrVal),
      cqi: inRange(pick(r, 'lte_cqi', 'cqi'), 1, 15),
      dlMcs: inRange(pick(r, 'lte_dl_mcs', 'lte_mcs', 'dl_mcs'), 0, 31),
      ulMcs: inRange(pick(r, 'lte_ul_mcs', 'ul_mcs'), 0, 31),
      // قوة إرسال الراوتر (dBm) — عالية = البرج بعيد والراوتر يصارخ عشان يوصله
      txPower: ((t) => (t !== undefined && t >= -50 && t <= 33 ? t : undefined))(num(pick(r, 'tx_power'))),
      nrCqi: nrOn ? inRange(pick(r, 'Z5g_CQI', 'nr5g_cqi', 'nr_cqi'), 1, 15) : undefined,
      nrDlMcs: nrOn ? inRange(pick(r, 'Z5g_dl_mcs', 'nr5g_dl_mcs', 'nr5g_mcs', 'nr_mcs'), 0, 31) : undefined,
    };
  }

  async getSnapshot(): Promise<SignalSnapshot> {
    const sig = await this.getSignal();
    const ca = await this.getCarriers().catch(() => [] as Carrier[]);
    const cells = await this.getCells().catch(() => [] as CellTower[]);
    return buildSnapshot(sig, ca, cells, { driverId: this.id, driverName: this.name });
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    await this.ensure();
    const r = await this.get(['network_provider', 'network_type', 'ppp_status', 'modem_main_state', 'rmcc', 'rmnc']);
    const state = (r.modem_main_state || '') + ' ' + (r.ppp_status || '');
    const type = (pick(r, 'network_type') ?? '').trim();
    // تجربة حقيقية (٦ أكتوبر ٢٠٢٦): ppp_status في ZTE ما يعكس حالة الأبراج — الراوتر ماسك
    // B3 + n40 بإشارة ممتازة وهو يقول disconnected. فنعتمد على نوع الشبكة:
    // LIMITED_SERVICE / NO_SERVICE = الأبراج طايحة، وأي نوع ثاني (LTE / ENDC / SA...) = متصل.
    const connected = type
      ? !/LIMITED|NO[_ ]?SERVICE|NOSERVICE/i.test(type)
      : /connect|working/i.test(state);
    return {
      operator: pick(r, 'network_provider'),
      plmn: plmnOf(pick(r, 'rmcc'), pick(r, 'rmnc')),
      mode: type || undefined,
      connected,
      sim: zteSimState(r.modem_main_state),
    };
  }

  /** المحاولات الباقية لكود فك الشبكة — نفس cmd=unlock_nck_time في service.js */
  async getNckLeft(): Promise<number | undefined> {
    await this.ensure();
    const r = await this.get(['unlock_nck_time']).catch(() => ({} as Record<string, string>));
    const n = Number(r.unlock_nck_time);
    return r.unlock_nck_time !== undefined && r.unlock_nck_time !== '' && Number.isFinite(n) ? n : undefined;
  }

  /**
   * كود فك الشبكة — نفس Ot() في service.js: goformId=UNLOCK_NETWORK + unlock_network_code،
   * والنجاح = modem_main_state يطلع من «modem_imsi_waitnck» (الصفحة تشيك ٦ مرات كل ثانية).
   */
  async unlockNetwork(code: string): Promise<{ ok: boolean; left?: number }> {
    await this.ensure();
    const c = code.trim();
    if (!/^\d{8,16}$/.test(c)) throw noChange('كود الفك أرقام بس (غالباً ٨ أو ١٦ رقم) — ما أرسلنا شي.');
    const st = await this.get(['modem_main_state']).catch(() => ({} as Record<string, string>));
    if (zteSimState(st.modem_main_state) !== 'nck') throw noChange('الراوتر ما يطلب كود فك الحين — ما أرسلنا شي.');
    const out = await this.post({ goformId: 'UNLOCK_NETWORK', unlock_network_code: c });
    diag(`[zte] UNLOCK_NETWORK → ${out.slice(0, 60)}`);
    let ok = false;
    if (classifyZteWrite(out) === 'ok') {
      for (let i = 0; i < 6 && !ok; i++) {
        await sleep(1000);
        const s2 = await this.get(['modem_main_state']).catch(() => ({} as Record<string, string>));
        ok = !!s2.modem_main_state && zteSimState(s2.modem_main_state) !== 'nck';
      }
    }
    return { ok, left: await this.getNckLeft().catch(() => undefined) };
  }

  /** التجوال: simcard_roam (Home/Internal/International) + rmcc/rmnc (الشبكة الحالية) + sim_imsi — قراءة بس */
  async getRoaming(): Promise<{ flag?: boolean; scope?: 'national' | 'international'; home?: string; serving?: string }> {
    await this.ensure();
    const r = await this.get(['simcard_roam', 'rmcc', 'rmnc', 'sim_imsi', 'network_provider']);
    const roam = (pick(r, 'simcard_roam') ?? '').trim().toLowerCase();
    const flag = roam === 'home' ? false : roam === 'internal' || roam === 'international' ? true : undefined;
    const scope = roam === 'internal' ? 'national' as const : roam === 'international' ? 'international' as const : undefined;
    const imsi = (pick(r, 'sim_imsi') ?? '').replace(/\D/g, '');
    return {
      flag, scope,
      home: imsi.length >= 5 ? imsi.slice(0, 5) : undefined,
      serving: plmnOf(pick(r, 'rmcc'), pick(r, 'rmnc')) ?? pick(r, 'network_provider'),
    };
  }

  async isConnected(): Promise<boolean> {
    const n = await this.getNetworkInfo();
    return !!n.connected;
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    await this.ensure();
    const r = await this.get([
      'wa_inner_version', 'cr_version', 'hardware_version', 'wan_ipaddr',
      'network_provider', 'modem_main_state', 'prefer_dns_manual',
    ]);
    return {
      model: pick(r, 'wa_inner_version'),
      software: pick(r, 'cr_version', 'wa_inner_version'),
      hardware: pick(r, 'hardware_version'),
      wanIp: pick(r, 'wan_ipaddr'),
      dns: pick(r, 'prefer_dns_manual'),
      operator: pick(r, 'network_provider'),
      simStatus: pick(r, 'modem_main_state'),
    };
  }

  /**
   * حرارة القطع (ZTE 5G: MU5001 / MC801A / MC888...). الأسماء تختلف بين الفيرموير — نقرأ المعروفة ونعرض اللي رجع.
   * القيم بالدرجة المئوية؛ بعض الأجهزة ترجعها ×١٠ أو ×١٠٠٠ فنصحّحها، واللي برا ٠–١٣٠ نتجاهله.
   */
  async getTemps(): Promise<DeviceTemp[]> {
    await this.ensure();
    const F: [string, string][] = [
      ['pm_sensor_pa1', 'المرسل'],
      ['pm_sensor_mdm', 'المودم'],
      ['pm_modem_5g', 'مودم 5G'],
      ['pm_sensor_5g', 'شريحة 5G'],
      ['pm_sensor_ambient', 'داخل الجهاز'],
      ['wifi_chip_temp', 'الواي فاي'],
    ];
    const r = await this.get(F.map(f => f[0])).catch(() => ({} as Record<string, string>));
    const out: DeviceTemp[] = [];
    for (const [k, label] of F) {
      let v = parseFloat((r[k] ?? '').toString());
      if (!Number.isFinite(v)) continue;
      if (v > 1000) v = v / 1000; else if (v > 150) v = v / 10;
      if (v <= 0 || v > 130) continue;
      out.push({ key: k, label, c: Math.round(v) });
    }
    return out;
  }

  async getTraffic(): Promise<Traffic> {
    await this.ensure();
    const r = await this.get(['realtime_tx_thrpt', 'realtime_rx_thrpt', 'realtime_time', 'realtime_rx_bytes', 'realtime_tx_bytes']);
    return {
      downBytesPerSec: num(r.realtime_rx_thrpt) ?? 0,
      upBytesPerSec: num(r.realtime_tx_thrpt) ?? 0,
      connectedSecs: num(r.realtime_time) ?? 0,
      sessionDownBytes: num(r.realtime_rx_bytes),
      sessionUpBytes: num(r.realtime_tx_bytes),
    };
  }

  async getUsage(): Promise<Usage> {
    await this.ensure();
    const r = await this.get(['monthly_rx_bytes', 'monthly_tx_bytes', 'realtime_rx_bytes', 'realtime_tx_bytes', 'monthly_time']);
    return {
      downloadBytes: num(pick(r, 'monthly_rx_bytes', 'realtime_rx_bytes')) ?? 0,
      uploadBytes: num(pick(r, 'monthly_tx_bytes', 'realtime_tx_bytes')) ?? 0,
      monthSecs: num(r.monthly_time),
    };
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    await this.ensure();
    const raw = await this.getRaw('station_list');
    if (!raw) return [];
    const list: unknown = raw.station_list ?? raw.lan_station_list;
    if (!Array.isArray(list)) return [];
    const out: ConnectedDevice[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const d = item as Record<string, unknown>;
      const macRaw = d.mac_addr ?? d.mac;
      if (typeof macRaw !== 'string' || !macRaw) continue;
      const mac = macRaw.toUpperCase();
      // تحقق بسيط من شكل MAC — يمنع عرض قيم غريبة
      if (!/^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/.test(mac)) continue;
      const ipRaw = d.ip_addr ?? d.ip;
      const nameRaw = d.hostname ?? d.host_name;
      out.push({
        mac,
        ip: typeof ipRaw === 'string' ? ipRaw : undefined,
        name: typeof nameRaw === 'string' ? nameRaw : undefined,
        blocked: false,
        ...(zteWifi(d.interfacetype) ? { wifi: zteWifi(d.interfacetype) } : {}),
      });
    }
    // الاسم المكتوب في الراوتر يغلب اسم الجهاز — مثل صفحته (hostNameList)
    const names = out.length ? zteNames(await this.getRaw('hostNameList').catch(() => null)) : null;
    if (!names?.size) return out;
    return out.map(d => (names.has(d.mac.replace(/-/g, ':')) ? { ...d, name: names.get(d.mac.replace(/-/g, ':')), hostName: d.name } : d));
  }
  /** الأمر في صفحات goform كلها اللي وصلتنا؛ ومنها G5؛ راوتر الكتابة فيه موقوفة ← لا */
  async canRenameDevice(): Promise<boolean> {
    const p = await this.identify().catch(() => null);
    return !!p && (!p.writeUnverified || !!p.writeAllow?.includes('EDIT_HOSTNAME'));
  }
  async renameDevice(mac: string, name: string): Promise<void> {
    await this.ensure();
    await zteRename({
      getRaw: f => this.getRaw(f),
      // صيغة التوقيع معروفة ← الرفض من الأمر نفسه، ما ندوّر صيغ ثانية
      act: b => this.act(b, { noAdCycle: !!this.adFormula || AD_LEARNED.has(this.host) }),
      refused: o => this.rejected('تغيير اسم الجهاز', o),
    }, mac, name, ms => new Promise(r => setTimeout(r, ms)));
  }

  /**
   * استهلاك كل جهاز — نفس صفحة ZTE (service.js في G5 / U30 Pro / MF297DH، FULL نوفمبر):
   *   cmd=userflowEnable,userflowCount ← العدّاد شغّال؟ وكم جهاز
   *   cmd=userflowInfo_0,…,userflowInfo_<n-1> (multi_data) ← كل واحد "MAC,تنزيل,رفع,المجموع"
   * الوحدة ما تبيّنت من الصفحة ← الواجهة تعرض الترتيب والنسبة. أول مرة نكتب عيّنة (بدون MAC) للتشخيص.
   * راوتر ما يعرف userflowEnable (الرد بدونه) ← null.
   */
  private usageLogged = false;
  async getDeviceUsage(): Promise<DeviceUsageReport | null> {
    await this.ensure();
    const h = await this.get(['userflowEnable', 'userflowCount']).catch(() => ({} as Record<string, string>));
    // goform يرجّع "" لأي حقل ما يعرفه ← فاضيين الاثنين = ما فيه عدّاد
    if (!h.userflowEnable && !h.userflowCount) return null;
    const enabled = h.userflowEnable === '1';
    const n = Math.min(64, Math.max(0, parseInt(h.userflowCount ?? '0', 10) || 0));
    const prof = await this.identify().catch(() => null);
    const out: DeviceUsageReport = { enabled, list: [], canEnable: !prof?.pinned };
    if (!n) return out;
    const r = await this.get(Array.from({ length: n }, (_, i) => `userflowInfo_${i}`));
    const names = new Map<string, ConnectedDevice>();
    for (const d of await this.getDevices().catch(() => [] as ConnectedDevice[])) names.set(d.mac.toUpperCase(), d);
    for (let i = 0; i < n; i++) {
      const p = String(r[`userflowInfo_${i}`] ?? '').split(',');
      const mac = (p[0] ?? '').trim().toUpperCase();
      if (!/^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/.test(mac)) continue;
      const down = Number(p[1]) || 0, up = Number(p[2]) || 0;
      const total = Number(p[3]) || down + up;
      const dev = names.get(mac);
      out.list.push({ mac, name: dev?.name, ip: dev?.ip, down, up, total });
    }
    out.list.sort((a, b) => b.total - a.total);
    if (!this.usageLogged) {
      this.usageLogged = true;
      diag(`[zte] استهلاك الأجهزة: العدّاد=${enabled ? 'شغّال' : 'مطفي'} · ${out.list.length} جهاز · عيّنة (تنزيل,رفع,مجموع): ${out.list.slice(0, 3).map(x => `${x.down},${x.up},${x.total}`).join(' | ') || '—'}`);
    }
    return out;
  }

  /** تشغيل العدّاد — USER_FLOW_STATISTIC_SET {user_flow_enable:"1"} (نفس صفحتهم) + تأكد بالقراءة */
  async enableDeviceUsage(): Promise<void> {
    await this.ensure();
    const prof = await this.identify().catch(() => null);
    if (prof?.pinned) throw noChange('هالراوتر ما نغيّر إعداداته من هنا');
    await this.act({ goformId: 'USER_FLOW_STATISTIC_SET', user_flow_enable: '1' });
    await new Promise(res => setTimeout(res, 1200));
    const h = await this.get(['userflowEnable', 'userflowCount']);
    if (h.userflowEnable !== '1') throw new Error('الراوتر ما شغّل عدّاد الاستهلاك — جرّب بعد شوي');
  }

  async getCells(): Promise<CellTower[]> {
    await this.ensure();
    const s = await this.getSignal();
    const out: CellTower[] = [];
    // s.band نص الدمج "15MHz@1650(B3) + ..." — أول رقم فيه عرض النطاق مو التردد،
    // فنأخذ التردد من داخل القوسين
    const ca = parseZteCa(s.band);
    const pcc = ca.find(c => c.role === 'PCC');
    if (s.rsrp !== undefined || s.pci) {
      out.push({
        kind: 'serving', tech: 'LTE', pci: s.pci, cellId: s.cellId,
        arfcn: s.earfcn ?? pcc?.arfcn, band: pcc?.band ?? lteBandOf(num(s.earfcn)),
        rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr, rssi: s.rssi,
      });
    }
    if (s.nrRsrp !== undefined) {
      out.push({
        kind: 'serving', tech: 'NR', pci: s.nrPci, arfcn: s.nrArfcn,
        band: bandNum(s.nrBand), rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr,
      });
    }
    // النواقل الثانوية — من getCarriers لأنها تعطي رقم البرج (PCI) كمان
    const scc = (await this.getCarriers().catch(() => [] as Carrier[]))
      .filter(c => c.role === 'SCC' && c.tech === 'LTE');
    if (scc.length) {
      for (const c of scc) {
        out.push({ kind: 'secondary', tech: 'LTE', band: c.band, arfcn: c.arfcn, pci: c.pci, rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr });
      }
    } else {
      for (const c of ca) {
        if (c.role !== 'SCC') continue;
        out.push({ kind: 'secondary', tech: c.tech, band: c.band, arfcn: c.arfcn });
      }
    }
    // U30 Pro: neighbor_cell_info مصفوفة JSON (band/earfcn/pci/rsrp/rsrq/sinr)
    if (await this.isU30()) {
      for (const c of await u30Neighbors(this.io()).catch(() => [])) {
        if (c.pci === s.pci && c.arfcn === s.earfcn) continue;
        out.push({ kind: 'neighbor', tech: 'LTE', arfcn: c.arfcn, band: c.band ?? lteBandOf(num(c.arfcn)), pci: c.pci, rsrp: c.rsrp, rsrq: c.rsrq, sinr: c.sinr });
      }
      return out;
    }
    // الأبراج المجاورة (MU5001): "earfcn,pci,rsrq,rsrp,rssi;..." — PCI هنا عشري،
    // وأول سطر غالباً هو البرج الحالي نفسه فنتخطاه
    try {
      const r = await this.get(['ngbr_cell_info']);
      for (const row of (r.ngbr_cell_info || '').split(';')) {
        const p = row.split(',').map(x => x.trim());
        if (p.length < 4 || !p[0]) continue;
        if (p[1] === s.pci && p[0] === s.earfcn) continue;
        const earfcn = num(p[0]);
        out.push({
          kind: 'neighbor', tech: 'LTE',
          arfcn: p[0], band: lteBandOf(earfcn), pci: p[1],
          rsrq: num(p[2]), rsrp: num(p[3]), rssi: num(p[4]),
        });
      }
    } catch {}
    return out;
  }

  // ─── الإعدادات الأصلية والإنقاذ ───
  useBaseline(b: Record<string, string> | null) { this.orig = b; }
  private baseLte(): number[] | null {
    const l = bandsFromMask(this.orig?.lte_band_lock);
    return l.length ? l : null;
  }
  private baseNr(): number[] | null {
    const l = nrList((this.orig && pick(this.orig, 'nr5g_nsa_band_lock', 'nr5g_band_lock', 'nr5g_sa_band_lock')) || undefined);
    return l.length ? l : null;
  }

  async readBaseline(): Promise<Record<string, string> | null> {
    await this.ensure();
    if (await this.isU30()) {
      const [cur, sup] = [await u30ReadLock(this.io()), await u30Supported(this.io())];
      if (u30Locked(cur.lte, sup.lte).length || u30Locked(cur.nr, sup.nr).length) return null;
      if ((await u30CellLocks(this.io()).catch(() => [])).length) return null;
      if (cur.mode === 'Only_LTE' || cur.mode === 'Only_5G') return null;
      return { u30_lte: cur.lte.join(','), u30_nr: cur.nr.join(','), net_select: cur.mode };
    }
    const r = await this.get([
      'lte_band_lock', 'nr5g_nsa_band_lock', 'nr5g_sa_band_lock', 'nr5g_band_lock', 'net_select',
      'lte_pci_lock', 'lte_earfcn_lock', 'nr5g_cell_lock',
    ]);
    // مثبّت على برج؟ هذا مو الوضع الأصلي
    const ear = (r.lte_earfcn_lock || '').trim();
    const nrCell = (r.nr5g_cell_lock || '').split(',').map(x => x.trim());
    if ((ear && ear !== '0') || (nrCell.length >= 2 && nrCell[1] && nrCell[1] !== '0')) return null;
    // التثبيت عادة تردد أو ترددين — الأصلي فيه قائمة كاملة
    if (bandsFromMask(r.lte_band_lock).length < 4) return null;
    const mode = (r.net_select || '').trim();
    if (mode === 'Only_LTE' || mode === 'Only_5G') return null;
    const out: Record<string, string> = {};
    for (const k of ['lte_band_lock', 'nr5g_nsa_band_lock', 'nr5g_sa_band_lock', 'nr5g_band_lock', 'net_select']) {
      if (r[k] !== undefined && r[k] !== '') out[k] = r[k];
    }
    return out;
  }

  async restoreAll(baseline: Record<string, string> | null): Promise<void> {
    if (baseline) this.orig = baseline;
    await this.ensure();
    if (await this.isU30()) return this.u30RestoreAll(baseline);
    const ok: string[] = [];
    const step = async (name: string, fn: () => Promise<string>) => {
      try { if (/success/i.test(await fn())) ok.push(name); } catch (e) { this.log('restore', name, 'failed', (e as any)?.message); }
    };
    // ١. فك التثبيت على الأبراج
    await step('lte-cell', () => this.clearLteCell());
    await step('nr-cell', () => this.clearNrCell());
    // ٢. ترددات 4G: الأصلية لو نعرفها، وإلا قائمة واسعة، وإلا الافتراضية
    const pageBands = (await this.identify())?.pageBands;
    const lteTries = [
      this.baseLte(),
      pageBands?.lte,
      [...new Set([...DEFAULT_LTE, ...WIDE_LTE])].sort((a, b) => a - b),
      DEFAULT_LTE,
    ].filter((x): x is number[] => !!x && x.length > 0);
    for (const bands of lteTries) {
      const before = ok.length;
      await step('lte-bands', () => this.act({
        goformId: 'BAND_SELECT', is_gw_band: '0', gw_band_mask: '0',
        is_lte_band: '1', lte_band_mask: maskFromBands(bands),
      }));
      if (ok.length > before) break;
    }
    // ٣. ترددات 5G
    for (const nr of [this.baseNr(), pageBands?.nr, SAFE_NR].filter((x): x is number[] => !!x && x.length > 0)) {
      const before = ok.length;
      await step('nr-bands', () => this.act({ goformId: 'WAN_PERFORM_NR5G_BAND_LOCK', nr5g_band_mask: nr.join(',') }));
      if (ok.length > before) break;
    }
    // ٤. وضع الشبكة: الأصلي أو تلقائي
    // «WL_AND_5G» فيها 3G — والـ 3G شبه متوقفة عندنا فيعلق على LIMITED_SERVICE_WCDMA.
    // نرجّع الأصلي لو ما فيه 3G، وإلا 4G + 5G
    const origMode = (this.orig?.net_select || '').trim();
    const mode = origMode && !/^WL|WCDMA|GSM/i.test(origMode) ? origMode : CODE_TO_ZTE['0803'];
    await step('mode', () => this.putMode(mode));
    this.log('restoreAll ok:', ok.join(','));
    if (!ok.length) throw new Error('الراوتر ما قبل أي أمر — تأكد إنك متصل بالواي فاي حقه وجرّب مرة ثانية');
    // ٥. إعادة تشغيل عشان كل شي يتطبّق
    await this.assertWritable('REBOOT_DEVICE');
    try { await this.post({ goformId: 'REBOOT_DEVICE' }); } catch {}
  }

  // ─── الترددات ───
  private async readLocks() {
    const r = await this.get(['lte_band_lock', 'nr5g_nsa_band_lock', 'nr5g_sa_band_lock', 'nr5g_band_lock']);
    const lte = bandsFromMask(r.lte_band_lock);
    const nr = nrList(pick(r, 'nr5g_nsa_band_lock', 'nr5g_band_lock', 'nr5g_sa_band_lock'));
    return { lte, nr };
  }

  async getBandConfig(): Promise<BandConfig> {
    await this.ensure();
    if (await this.isU30()) return this.u30BandConfig();
    const { lte, nr } = await this.readLocks();
    const bl = this.baseLte();
    const bn = this.baseNr();
    const page = (await this.identify())?.pageBands;
    const supported = [...new Set([...(page?.lte ?? DEFAULT_LTE), ...lte, ...(bl ?? [])])].sort((a, b) => a - b);
    const nrSupported = [...new Set([...(page?.nr ?? DEFAULT_NR), ...nr, ...(bn ?? [])])].sort((a, b) => a - b);
    // لو نعرف الأصلي: مو مقفول طالما كل الترددات الأصلية مفتوحة
    const locked = lte.length === 0 || (bl ? bl.every(b => lte.includes(b)) : supported.every(b => lte.includes(b))) ? [] : lte;
    // نفس القاعدة القديمة: لو فيها n40+n41+n78 كلها نعتبرها غير مثبّتة (قائمة الراوتر الأصلية تختلف من جهاز لجهاز)
    const nrLocked = nr.length === 0 || (bn ? bn.every(b => nr.includes(b)) : SAFE_NR.every(b => nr.includes(b))) ? [] : nr;
    // وضع الشبكة (net_select) — نحوّله لنفس أكواد هواوي عشان الشاشات تشتغل على الاثنين
    let mode = 'auto';
    let modes: { value: string; label: string }[] = [];
    try {
      const r = await this.get(['net_select']);
      const raw = (r.net_select || '').trim();
      if (raw) {
        mode = ZTE_TO_CODE[raw] ?? raw;
        // الموديل يعرف خياراته (MU5001: بدون 5G SA) — غيره القائمة العامة
        modes = (await this.identify())?.netModes ?? [
          { value: '00', label: 'تلقائي' },
          { value: '0803', label: '4G + 5G' },
          { value: '03', label: '4G فقط' },
          { value: '08', label: '5G فقط (SA)' },
        ];
      }
    } catch {}
    // اللي نجرّبه تلقائياً: إعداد الراوتر الأصلي (أو المصنع) + المكتوب حالياً — مو DEFAULT_NR (أغلبها يرفضها الفيرموير)
    const nrPreferred = [...new Set([...(bn ?? page?.nr ?? SAFE_NR), ...nr])].sort((a, b) => a - b);
    // موديل 4G بس (مثل U10S Pro) أو ما يقبل تثبيت 5G ← ما نعرض خيارات 5G
    const prof = await this.identify();
    if (prof?.nrLock === false) return { supported, locked, nrSupported: [], nrLocked: [], nrPreferred: [], nrLockable: false, mode, modes };
    return { supported, locked, nrSupported, nrLocked, nrPreferred, mode, modes };
  }

  /**
   * كتابة وضع الشبكة. بعض الفيرموير يرد «failure» وهو مطبّق (netmode-1227-074820: Only_LTE ← WL_AND_5G والقراءة بعدها
   * WL_AND_5G) — كنا نعيده بكل صيغ التوقيع ونقول «رفض». نرسل مرة، نقرأ net_select، وبعدها الطريق الكامل لو ما تغيّر.
   */
  private async putMode(v: string): Promise<string> {
    const body = { goformId: 'SET_BEARER_PREFERENCE', BearerPreference: v };
    const applied = async () => ((await this.get(['net_select']).catch(() => ({} as Record<string, string>))).net_select || '').trim() === v;
    let out = await this.act(body, { once: true });
    if (/success/i.test(out)) return out;
    for (let i = 0; i < 3; i++) {
      await new Promise(r => setTimeout(r, 600));
      if (await applied()) { diag(`[zte] وضع الشبكة ${v}: الرد failure بس انطبق`); return '{"result":"success"}'; }
    }
    out = await this.act(body);
    if (!/success/i.test(out) && await applied()) return '{"result":"success"}';
    return out;
  }

  /** وضع الشبكة: 00 تلقائي، 0803 = 4G+5G، 03 = 4G فقط، 08 = 5G فقط (SA) — أو القيمة الأصلية كما هي */
  async setNetworkMode(mode: string): Promise<void> {
    await this.ensure();
    const v = CODE_TO_ZTE[mode] ?? mode;
    { const ng = await this.ubusFirst(); if (ng) { try { await ng.setNetworkMode(v); return; } catch (e) { this.log('ubus write failed → goform', (e as any)?.message); } } }
    const out = await this.putMode(v);
    if (!/success/i.test(out)) {
      const ng = (await this.identify())?.pinned ? null : await this.ngWriter();
      if (ng) { await ng.setNetworkMode(v); return; }
      throw this.rejected('تغيير وضع الشبكة', out);
    }
  }

  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    await this.ensure();
    if (await this.isU30()) {
      // صفحة الراوتر نفسها تعيد التشغيل بعد تغيير الترددات — بدونها ما يتطبّق
      if (await u30SetBands(this.io(), bands, nrBands)) await this.rebootAndWait();
      return;
    }
    if (bands !== 'keep' && bands.length) await this.assertCellFits(bands);
    if (bands !== 'keep') await this.setLteBands(bands);
    if (nrBands) await this.setNrBands(nrBands);
  }
  /**
   * الراوتر مثبّت على خلية، وترددها مو من الترددات المطلوبة ← ما يقدر يمسك شي: «بلا خدمة» لين ينفك.
   * MU5001 حسن ١٩ ديسمبر: مثبّت على خلية 274 (B3) وطلب B1 ← ما رجعت الإشارة لين إعادة التشغيل.
   * نوقف قبل أي أمر، وما نفك من نفسنا: الفك على هالموديلات ممكن ينرفض.
   */
  private async assertCellFits(bands: number[]): Promise<void> {
    const r = await this.get(['lte_pci_lock', 'lte_earfcn_lock']).catch(() => null);
    if (!r) return;
    const cell = lteCell(r);
    if (cell === 'off') return;
    const [pci, ear] = cell.split('/');
    const b = lteBandOf(num(ear));
    if (!b || bands.includes(b)) return;
    diag(`[zte] cell lock ${cell} (B${b}) ≠ ${bands.map(x => 'B' + x).join('+')} — وقفنا`);
    throw noChange(`راوترك مثبّت على خلية ${pci} وترددها B${b}، والترددات اللي اخترتها ما فيها B${b} — لو طبّقناها تروح الإشارة. ما غيّرنا أي شي. أضف B${b} لاختيارك، أو فك تثبيت الخلية من شاشة الأبراج وجرّب مرة ثانية.`);
  }
  private async setLteBands(bands: number[]): Promise<void> {
    // «فك التثبيت» = الترددات الأصلية للراوتر لو نعرفها (مو قائمة تخمينية — كانت تشيل ترددات زي B38 ويطيح الراوتر بدون خدمة)
    const all = this.baseLte() ?? [...new Set([...((await this.identify())?.pageBands?.lte ?? DEFAULT_LTE), ...(await this.readLocks()).lte])];
    const lte = bands.length ? bands : all;
    { const ng = await this.ubusFirst(); if (ng) { try { await ng.setBand(lte, undefined); return; } catch (e) { this.log('ubus write failed → goform', (e as any)?.message); } } }
    // بعض الفيرموير (MC888/MC889…) يبي القناع ١٢ خانة بالضبط: 0x000000000005 بدل 0x5
    const short = maskFromBands(lte);
    const padded = '0x' + short.slice(2).padStart(12, '0');
    const pin = (await this.identify())?.pinned;
    // موديل مقفول (MU5001): القناع اللي ثبت عنده بس — بدون تجارب
    const masks = pin ? [pin.lteMask === 'padded' ? padded : short] : [...new Set(this.ltePad ? [padded, short] : [short, padded])];
    const send = (m: string) => this.act({
      goformId: 'BAND_SELECT',
      is_gw_band: '0', gw_band_mask: '0',
      is_lte_band: '1', lte_band_mask: m,
    });
    let out = '';
    for (const m of masks) {
      out = await send(m);
      if (/success/i.test(out)) { this.ltePad = m === padded && m !== short; return; }
    }
    if (pin) throw this.rejected('تثبيت الترددات', out);
    // آخر شي: جلسة مطوّر (بعض الأجهزة تشترطها للتثبيت)
    if (await this.devLogin()) {
      for (const m of masks) {
        out = await send(m);
        if (/success/i.test(out)) { this.ltePad = m === padded && m !== short; return; }
      }
    }
    // أجهزة ZTE الجديدة (MC801A Pro بصفحة G5…): القراءة goform بس الكتابة عبر ubus
    const ng = await this.ngWriter();
    if (ng) { await ng.setBand(lte, undefined); return; }
    throw this.rejected('تثبيت الترددات', out);
  }
  private ltePad = false;
  private profile: ModelProfile | null = null;
  /** الموديل من wa_inner_version/web_version — بدون دخول */
  async identify(): Promise<ModelProfile | null> {
    if (this.profile) return this.profile;
    try {
      const r = await this.get(['wa_inner_version', 'web_version', 'hardware_version']);
      if (!r.wa_inner_version && !r.web_version) return null;
      this.profile = identifyZte(r.wa_inner_version, r.web_version, r.hardware_version);
      this.log('model:', this.profile.label, '· write:', this.profile.write);
    } catch { return null; }
    return this.profile;
  }
  /** الموديل معروف إنه يكتب عبر ubus؟ نروح له على طول بدل ما نجرّب goform ونفشل */
  private async ubusFirst(): Promise<ZteNgDriver | null> {
    const p = await this.identify();
    return p?.write === 'ubus' ? await this.ngWriter() : null;
  }
  /** كاتب احتياطي عبر ubus (undefined = ما فحصنا، null = الجهاز ما يدعمه) */
  private ng: ZteNgDriver | null | undefined;
  private async ngWriter(): Promise<ZteNgDriver | null> {
    if (this.ng !== undefined) return this.ng;
    this.ng = null;
    try {
      const d = new ZteNgDriver();
      if (await d.detect(this.host)) {
        await d.login(this.host, '', this.password);
        this.ng = d;
        this.log('writer: ubus (zwrt) — goform رفض الكتابة');
      }
    } catch { this.ng = null; }
    return this.ng;
  }
  /** أي أمر 5G قبله الراوتر: classic = WAN_PERFORM_NR5G_BAND_LOCK (MU5001)، sansa = الأحدث مع type */
  private nrCmd: 'classic' | 'sansa' | null = null;
  private async setNrBands(nrBands: number[]): Promise<void> {
    const cur = (await this.readLocks()).nr;
    // «أي 5G» (تلقائي) والراوتر ما فيه قفل 5G أصلاً (أو ما يعطيه): ما فيه شي نغيّره.
    // قبل: نرسل قائمة افتراضية، والراوتر (4G بس / ما يقبل) يرفض ← «الراوتر رفض» ← إرجاع (تقرير ٢٥ أكتوبر، ZTE على Infinix)
    if (!nrBands.length && !cur.length) return;
    // الراوتر رفض كل أوامر 5G قبل (كل الصيغ + المطوّر + ubus) — ما نعيد ١٤ أمر كل ضغطة
    if (this.nrDead) throw this.rejected('تثبيت ترددات 5G', 'failure');
    const nr = nrBands.length ? nrBands : (this.baseNr() ?? (await this.identify())?.pageBands?.nr ?? SAFE_NR);
    const same = cur.length === nr.length && nr.every(b => cur.includes(b));
    if (same) return;
    { const ng = await this.ubusFirst(); if (ng) { try { await ng.setNrBandsTyped(nr, (await this.nrType()) === '1'); return; } catch (e) { this.log('ubus write failed → goform', (e as any)?.message); } } }
    const pinNr = (await this.identify())?.pinned?.nrCmd;
    const classic = (m: string) => this.act({ goformId: 'WAN_PERFORM_NR5G_BAND_LOCK', nr5g_band_mask: m });
    const sansa = async (m: string) => this.act({
      goformId: 'WAN_PERFORM_NR5G_SANSA_BAND_LOCK', nr5g_band_mask: m, type: await this.nrType(),
    });
    const ok = (o: string) => /success/i.test(o);
    const tryAll = async (m: string): Promise<string> => {
      const order = pinNr ? [pinNr === 'sansa' ? sansa : classic] : this.nrCmd === 'sansa' ? [sansa, classic] : [classic, sansa];
      let o = '';
      for (const f of order) {
        o = await f(m);
        if (ok(o)) { this.nrCmd = f === sansa ? 'sansa' : 'classic'; return o; }
      }
      return o;
    };
    let o2 = await tryAll(nr.join(','));
    if (!ok(o2) && !nrBands.length) o2 = await tryAll(SAFE_NR.join(','));
    // آخر شي: جلسة مطوّر ثم نعيد
    if (!ok(o2) && pinNr) throw this.rejected('تثبيت ترددات 5G', o2);
    if (!ok(o2) && await this.devLogin()) o2 = await tryAll(nr.join(','));
    if (!ok(o2)) {
      const ng = await this.ngWriter();
      if (ng) { await ng.setNrBandsTyped(nr, (await this.nrType()) === '1'); return; }
      this.nrDead = true;
      throw this.rejected('تثبيت ترددات 5G', o2);
    }
  }
  private nrDead = false;

  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig();
    if (!c.locked.length && !c.nrLocked.length) return null;
    return { bands: c.locked, nrBands: c.nrLocked };
  }

  /**
   * ردود الدمج الخام (قراءة بس، ٢٨ نوفمبر): بعض الفيرمويرات تعطي lte_multi_ca_scell_sig_info
   * (كود صفحاتها يطلبه مع lte_multi_ca_scell_info) — صيغته ما نعرفها للحين، فنرسله تقرير مرة وحدة قبل ما نقرأ منه.
   */
  async getCaRaw(): Promise<Record<string, string>> {
    await this.ensure();
    const keys = ['wan_lte_ca', 'lte_band', 'lte_rsrp', 'lte_snr', 'lte_multi_ca_scell_info', 'lte_multi_ca_scell_sig_info',
      'lte_ca_scell_info', 'nr_multi_ca_scell_info', 'nr5g_action_band', 'Z5g_rsrp'];
    const r = await this.get(keys);
    const out: Record<string, string> = {};
    for (const k of keys) out[k] = String(r[k] ?? '');
    return out;
  }

  /** النواقل: الأساسي 4G + 5G المرتبط (NSA) — الدمج الإضافي لو الراوتر يعطيه */
  async getCarriers(): Promise<Carrier[]> {
    await this.ensure();
    const un = await this.u30Net();
    const uc = un ? u30Carriers(un) : [];
    if (uc.length) return uc;
    const r = await this.get([
      'lte_band', 'wan_active_channel', 'lte_pci', 'lte_rsrp', 'lte_rsrq', 'lte_snr',
      'lte_ca_pcell_bandwidth', 'wan_lte_ca', 'lte_multi_ca_scell_info', 'lte_multi_ca_scell_sig_info',
      'nr5g_action_band', 'nr5g_action_channel', 'nr5g_pci',
      'Z5g_rsrp', 'Z5g_rsrq', 'Z5g_SINR', 'nr5g_bandwidth',
      'nr5g_band', 'nr5g_sa_band', 'nr5g_sa_pci', 'nr5g_dlEarfcn',
      'nr5g_dl_earfcn', 'nr5g_sa_arfcn', 'nr5g_rsrp', 'nr5g_sinr',
      'nr5g_rsrq', 'nr5g_dlbandwidth', 'nr5g_sa_bandwidth',
      // عرض 5G — كل فيرموير يسميه باسم (تطبيقات ثانية تعرضه، فالراوتر يعطيه)
      'nr5g_dl_bandwidth', 'nr_ca_pcell_bandwidth', 'nr5g_ca_pcell_bandwidth',
      // MC888/MC889: تردد 5G بوضع NSA + دمج 5G (أكثر من تردد 5G مع بعض)
      'nr5g_action_nsa_band', 'nr5g_nsa_bandwidth', 'nr_ca_pcell_band', 'nr_multi_ca_scell_info',
    ]);
    const out: Carrier[] = [];
    const earfcn = num(r.wan_active_channel);
    const band = bandNum(r.lte_band) ?? lteBandOf(earfcn);
    if (band) {
      out.push({
        tech: 'LTE', role: 'PCC', band, arfcn: r.wan_active_channel || undefined, pci: hexPci(r.lte_pci), // hex دايماً مثل getSignal (١٩ ديسمبر: «107» = 263)
        bandwidth: num(r.lte_ca_pcell_bandwidth), rsrp: num(r.lte_rsrp), rsrq: num(r.lte_rsrq), sinr: num(r.lte_snr),
      });
    }
    if (/activ/i.test(r.wan_lte_ca || '') && !/deactiv|inactiv/i.test(r.wan_lte_ca || '')) {
      // إشارة كل ناقل (نفس ترتيب الصفوف) — من تقارير ca-sig ٢٨ نوفمبر
      const sig = sccSigRows(r.lte_multi_ca_scell_sig_info);
      const rows = (r.lte_multi_ca_scell_info || '').split(';').map(x => x.trim()).filter(Boolean);
      rows.forEach((row, i) => {
        const f = row.split(',').map(x => x.trim());
        if (f.length < 5) return;
        const b = bandNum(f[3]) ?? lteBandOf(num(f[4]));
        if (!b) return;
        const g = sig.length === rows.length ? sig[i] : undefined;
        out.push({
          tech: 'LTE', role: 'SCC', band: b, arfcn: f[4] || undefined,
          pci: pciDec(f[1]), bandwidth: num(f[5]),
          rsrp: g?.rsrp, rsrq: g?.rsrq, sinr: g?.sinr,
        });
      });
    }
    const nrBand = pick(r, 'nr5g_action_band', 'nr5g_action_nsa_band', 'nr_ca_pcell_band', 'nr5g_band', 'nr5g_sa_band');
    const nrRsrpV = pick(r, 'Z5g_rsrp', 'nr5g_rsrp');
    const nb = bandNum(nrBand);
    if (nb && nrRsrpV) {
      out.push({
        tech: 'NR', role: out.length ? 'SCC' : 'PCC', band: nb,
        arfcn: pick(r, 'Z5g_dlEarfcn', 'nr5g_action_channel', 'nr5g_dlEarfcn', 'nr5g_sa_arfcn') || undefined,
        pci: hexPci(pick(r, 'nr5g_pci', 'nr5g_sa_pci')),
        bandwidth: num(pick(r, 'nr5g_bandwidth', 'nr5g_dlbandwidth', 'nr5g_nsa_bandwidth', 'nr5g_sa_bandwidth', 'nr5g_dl_bandwidth', 'nr_ca_pcell_bandwidth', 'nr5g_ca_pcell_bandwidth')),
        rsrp: num(nrRsrpV),
        rsrq: num(pick(r, 'Z5g_rsrq', 'nr5g_rsrq')),
        sinr: num(pick(r, 'Z5g_SINR', 'nr5g_sinr')),
      });
      // دمج 5G: «idx,pci,?,band,arfcn,bw,?,rsrp,rsrq,sinr» لكل ناقل، مفصولة بـ ;
      for (const row of (r.nr_multi_ca_scell_info || '').split(';')) {
        const f = row.split(',').map(x => x.trim());
        if (f.length < 6) continue;
        const b = bandNum(f[3]);
        if (!b) continue;
        const rsrp = num(f[7]);
        out.push({
          tech: 'NR', role: 'SCC', band: b, arfcn: f[4] || undefined, pci: pciDec(f[1]),
          bandwidth: num((f[5] || '').replace(/MHz/i, '')),
          rsrp: rsrp !== undefined && rsrp < 0 ? rsrp : undefined,
          rsrq: num(f[8]), sinr: f[9] && f[9] !== '0.0' ? num(f[9]) : undefined,
        });
      }
    }
    return out;
  }

  // ─── التثبيت على برج (Cell Lock) ───

  async getCellLocks(): Promise<CellLockState[]> {
    await this.ensure();
    if (await this.isU30()) return (await u30CellLocks(this.io())).map(c => ({ tech: c.tech, pci: c.pci, arfcn: c.arfcn, band: c.tech === 'LTE' ? lteBandOf(num(c.arfcn)) : undefined }));
    const r = await this.get(['lte_pci_lock', 'lte_earfcn_lock', 'nr5g_cell_lock']);
    const out: CellLockState[] = [];
    const pci = (r.lte_pci_lock || '').trim();
    const ear = (r.lte_earfcn_lock || '').trim();
    if (pci && ear && ear !== '0' && !(pci === '1' && ear === '1')) out.push({ tech: 'LTE', pci, arfcn: ear, band: lteBandOf(num(ear)) });
    const nr = (r.nr5g_cell_lock || '').split(',').map(x => x.trim());
    if (nr.length >= 2 && nr[1] && nr[1] !== '0' && !nr.every(x => x === '1')) out.push({ tech: 'NR', pci: nr[0], arfcn: nr[1], band: bandNum(nr[2]) });
    return out;
  }

  async getCellLock(): Promise<CellLockState | null> {
    return (await this.getCellLocks())[0] ?? null;
  }

  private async servingPci(tech: 'LTE' | 'NR'): Promise<string | undefined> {
    const s = await this.getSignal();
    return tech === 'NR' ? s.nrPci : s.pci;
  }

  private async waitServing(tech: 'LTE' | 'NR', pci: string, ms: number): Promise<boolean> {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      await sleep(3000);
      try { if ((await this.servingPci(tech)) === pci) return true; } catch {}
    }
    return false;
  }

  /** يعيد تشغيل الراوتر وينتظره يرجع ويتصل (حتى ~٣ دقائق) */
  /** loginOnly: نطلع أول ما الراوتر يقبل الدخول — تجربة الفك تفحص الخدمة بنفسها، والانتظار هنا كان يضيف لين ١٥٠ث ودخول كل ثانيتين */
  private async rebootAndWait(loginOnly = false): Promise<void> {
    await this.assertWritable('REBOOT_DEVICE');
    try { await this.post({ goformId: 'REBOOT_DEVICE' }); } catch {}
    await sleep(25000);
    const deadline = Date.now() + 150000;
    let foreign = 0;
    while (Date.now() < deadline) {
      // سؤال سريع أول: رجع ولا لسا؟ عشان نمسكه أول ما يرد
      if (await this.answers()) {
        try {
          await this.login(this.host, '', this.password);
          if (loginOnly || await this.isConnected()) return;
          foreign = 0;
        } catch (e) {
          // الجوال على شبكة ثانية: الانتظار هنا ما يفيد — نطلع، وsafeApply يقول للعضو يرجع لواي فاي راوتره
          // قافل الدخول: تكرار المحاولة ما يفيد — runUnlockTest ينتظره ويقول للمستخدم
          if (loginOnly && /قفل تسجيل الدخول/.test(String((e as any)?.message ?? e))) return;
          foreign = (e as any)?.foreign ? foreign + 1 : 0;
          if (foreign >= 3) { diag('[zte] اللي يرد على العنوان مو راوتر ZTE — الجوال على شبكة ثانية'); return; }
        }
      }
      await sleep(2000);
    }
  }
  private async answers(): Promise<boolean> {
    try { await http(this.base() + '/', { headers: this.headers() }, 2500); return true; } catch { return false; }
  }

  /** لقطة إعدادات القفل قبل التجربة (قراءة فقط) — ترمي لو القراءة ناقصة */
  async readLockState(): Promise<LockSnapshot> {
    await this.ensure();
    if (await this.isU30()) {
      const d = await u30ReadLock(this.io());
      if (!d.lte.length) throw new Error('ما قدرنا نقرأ ترددات الراوتر كاملة — ما غيّرنا شي');
      return { driver: this.id, at: Date.now(), summary: u30Summary(d), data: { u30: d } };
    }
    const r = await this.get([...ZTE_LOCK_KEYS]);
    const data: ZteLockData = {};
    for (const k of ZTE_LOCK_KEYS) data[k] = (r[k] ?? '').trim();
    checkComplete(data);
    // التثبيت الآمن: الراوتر بدون قفل ← نحفظ الخلية اللي متصل عليها (ما تدخل في المقارنة — مفاتيح بـ _)
    if (this.safeCell() && lteCell(data) === 'off') {
      const s = await this.getSignal().catch(() => null);
      const pci = String(parsePci(s?.pci) ?? s?.pci ?? '').trim();
      const ear = (s?.earfcn ?? '').trim();
      if (pci && ear && ear !== '0') {
        data._home_pci = pci;
        data._home_earfcn = ear;
        HOME_CELL.set(this.host, { pci, earfcn: ear });
        this.log('home cell', pci, ear);
        if (this.profile?.cellTrial) {
          this.trial = { ...this.trial, home: { pci, earfcn: ear } };
          await saveCellTrial(this.host, this.profile.id, this.trial);
        }
      }
    }
    // التجربة: نفس الحماية لخلية 5G — الصيغة نفسها اللي تكتبها صفحته pci,arfcn,band,scs
    if (this.profile?.cellTrial && this.trial.on && nrCell(data) === 'off') {
      const s = await this.getSignal().catch(() => null);
      const pci = String(parsePci(s?.nrPci, 1007) ?? '').trim();
      const ar = (s?.nrArfcn ?? '').trim();
      const b = bandNum(s?.nrBand);
      const homeNr = /^\d+$/.test(pci) && /^[1-9]\d*$/.test(ar) && b ? `${pci},${ar},${b},${nrScs(b)}` : undefined;
      this.trial = { ...this.trial, homeNr };
      await saveCellTrial(this.host, this.profile.id, this.trial);
    }
    return { driver: this.id, at: Date.now(), summary: zteSummary(data), data };
  }
  /**
   * يرجّع اللقطة: نكتب بس الأجزاء اللي تغيّرت، وبعدها نقرأ ونقارن.
   * قفل البرج على الأجهزة اللي تحتاج إعادة تشغيل عشان تطبّقه: نعيد التشغيل وننتظر (مثل التثبيت نفسه).
   */
  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    await this.ensure();
    const u = (snap.data as { u30?: U30Lock })?.u30;
    if (u) return this.u30Restore(u);
    const d = snap.data as ZteLockData;
    const read = async () => {
      const r = await this.get([...ZTE_LOCK_KEYS]);
      const o: ZteLockData = {};
      for (const k of ZTE_LOCK_KEYS) o[k] = (r[k] ?? '').trim();
      return o;
    };
    const todo = zteDiff(d, await read());
    this.log('restore parts', todo.join(',') || 'none');
    const must = (what: string, out: string) => { if (!/success/i.test(out)) throw this.rejected(what, out); };
    // نفس طرق التثبيت (فيها البدائل: القناع الطويل، أمر 5G الجديد، دخول المطوّر، ubus)
    if (todo.includes('mode') && d.net_select) await this.setNetworkMode(d.net_select);
    if (todo.includes('lte') && lteBands(d).length) await this.setLteBands(lteBands(d));
    if (todo.includes('nr') && nrBands(d).length) await this.setNrBands(nrBands(d));
    let cellChanged = false;
    let homed = '', homedNr = '';
    const cellTodo = todo.filter(x => x === 'lteCell' || x === 'nrCell');
    const ct = cellTodo.length ? await this.cellStart('unlock', cellTodo.map(x => (x === 'nrCell' ? '5G' : '4G')).join('+')) : null;
    ct?.note(`إرجاع ← ${lteCell(d)} ${nrCell(d)}`);
    try {
    if (todo.includes('lteCell')) {
      const c = lteCell(d);
      let out = c === 'off'
        ? await this.clearLteCell()
        : await this.act({ goformId: 'LTE_LOCK_CELL_SET', lte_pci_lock: d.lte_pci_lock, lte_earfcn_lock: d.lte_earfcn_lock });
      // التثبيت الآمن: الفك انرفض ← نرجّعه على خليته الأصلية (حقيقية) بدل ما يبقى على خلية ما تمسك
      if (c === 'off' && !/success/i.test(out)) {
        const h = this.homeOf(d);
        if (h) { out = await this.relockHome(h); if (/success/i.test(out)) homed = `${h.pci}/${h.earfcn}`; }
      }
      must('إرجاع قفل برج 4G', out);
      cellChanged = true;
    }
    if (todo.includes('nrCell')) {
      const c = nrCell(d);
      let out = c === 'off'
        ? await this.clearNrCell()
        : await this.act({ goformId: 'NR5G_LOCK_CELL_SET', nr5g_cell_lock: d.nr5g_cell_lock });
      if (c === 'off' && !/success/i.test(out) && this.homeNr()) {
        out = await this.relockHomeNr();
        if (/success/i.test(out)) homedNr = this.homeNr()!.split(',').slice(0, 3).join('/');
      }
      must('إرجاع قفل برج 5G', out);
      cellChanged = true;
    }
    if (cellChanged && rebootToApply.has(this.host)) await this.rebootAndWait();
    if (ct) { if (homed || homedNr) ct.note(`على خليته ${homed || homedNr}`); const s = await this.cellService(ct); ct.end((homed || homedNr) && s === 'ok' ? 'home' : s); }
    } catch (e) {
      ct?.note(String((e as any)?.message ?? e));
      ct?.end('refused');
      throw e;
    } finally { this.ct = null; }
    // الراوتر يحدّث lte_band_lock بعد لحظة من «success» — كنا نقرأ بعد ٥٠ms ونقول «ما رجع» (تقرير ٢٥ أكتوبر)
    let left = zteDiff(d, await read());
    for (let i = 0; i < 4 && left.length; i++) {
      await new Promise(r => setTimeout(r, 1500));
      left = zteDiff(d, await read());
    }
    // رجّعناه على خليته الأصلية (الفك انرفض): قفل برج 4G = خليته = المطلوب
    if (homed && left.includes('lteCell') && lteCell(await read()) === homed) left = left.filter(x => x !== 'lteCell');
    if (homedNr && left.includes('nrCell') && nrCell(await read()) === homedNr) left = left.filter(x => x !== 'nrCell');
    this.log('restore verify', left.join(',') || 'match', homed ? '(home ' + homed + ')' : '');
    if (left.length) throw restoreMismatch(left.map(x => ZTE_PART_LABEL[x]));
  }
  async lockCell(t: CellLockTarget): Promise<void> {
    // كل الفحوص هنا قبل أي أمر — نعلّمها noChange عشان safeApply ما يرجّع ولا يفك شي
    // PCI في 5G لين ١٠٠٧ — بدون الحد الصح «882» كانت تنقرا هكس وتصير رقم غلط
    const pci = String(parsePci(t.pci, t.tech === 'NR' ? 1007 : 503) ?? t.pci ?? '').trim();
    const arfcn = (t.arfcn ?? '').trim();
    if (!pci) throw noChange('ما عندنا رقم البرج (PCI) — ما نقدر نثبّت عليه');
    if (!arfcn) throw noChange('الراوتر ما أعطانا رقم تردد هذا البرج (EARFCN) — ثبّت التردد بدلاً منه');
    if (t.tech === 'NR' && !t.band) throw noChange('ما نعرف تردد 5G لهذا البرج');
    try { await this.ensure(); } catch (e) { throw markNoChange(e); }
    // الموقوف ما ينرسل له شي (الواجهة تخفي الزر — هذا حماية ثانية)
    if (this.cellLockRisk) throw noChange(this.cellLockRisk);
    // 5G: موقوف إلا في التجربة (G5C Ooredoo — صفحته نفسها فيها زر قفل خلية 5G)
    if (t.tech === 'NR' && !this.profile?.cellTrial) throw noChange('تثبيت خلية 5G لسا موقوف على راوترك — ثبّت على خلية 4G أو على تردد 5G.');
    // التجربة: بدون خلية أصلية محفوظة ما عندنا رجعة ← ما نثبّت
    if (this.profile?.cellTrial && t.tech !== 'NR' && !this.trial.home) throw noChange('ما قدرنا نحفظ خليتك الحالية عشان نرجع لها لو صار شي — ما ثبّتنا شي. خل الراوتر متصل على 4G وجرّب مرة ثانية.');
    if (this.profile?.cellTrial && t.tech === 'NR' && !this.trial.homeNr) throw noChange('ما قدرنا نحفظ خلية 5G الحالية عشان نرجع لها لو صار شي — ما ثبّتنا شي. خل الراوتر ماسك 5G وجرّب مرة ثانية.');
    const ct = await this.cellStart('lock', t.tech === 'NR' ? '5G' : '4G');
    ct.note(`هدف ${pci}/${arfcn}`);
    try {
    let out: string;
    if (t.tech === 'NR') {
      if (!t.band) throw noChange('ما نعرف تردد 5G لهذا البرج');
      out = await this.act({ goformId: 'NR5G_LOCK_CELL_SET', nr5g_cell_lock: `${pci},${arfcn},${t.band},${nrScs(t.band)}` });
    } else {
      out = await this.act({ goformId: 'LTE_LOCK_CELL_SET', lte_pci_lock: pci, lte_earfcn_lock: arfcn });
    }
    if (!/success/i.test(out)) { ct.note(`انرفض: ${out || 'بدون رد'}`); ct.end('refused'); throw this.rejected('التثبيت على البرج', out); }
    this.log('cell-lock set', t.tech, pci, arfcn);
    if ((t.tech === 'NR' ? OFFICIAL_UNLOCK_NR : OFFICIAL_UNLOCK_LTE).has(this.profile?.id ?? '')) {
      const v = await this.waitCell(t.tech, x => x.startsWith(`${pci}/${arfcn}`));
      ct.note(`انقبل ← يقرا ${v}`);
      if (!v.startsWith(`${pci}/${arfcn}`)) {
        // نسخة ثانية تحفظ القفل بخانات غير اللي نقراها ← ما نقدر نعرف متى انفك، فنلغيه الحين
        const un = await this.officialUnlock(t.tech).catch(() => '');
        ct.note(`ألغيناه: ${/success/i.test(un) ? 'انقبل' : 'انرفض'}`);
        ct.end('readback');
        throw new Error('الراوتر قال تم بس ما قدرنا نتأكد إن التثبيت انحفظ، فلغيناه. وصلنا الخطأ — استخدم تثبيت الترددات بداله.');
      }
    }
    // بعض الإصدارات تطبّقه فوراً — وأغلبها تحتاج إعادة تشغيل
    if (!rebootToApply.has(this.host) && await this.waitServing(t.tech, pci, 12000)) { ct.note('مسك بدون إعادة تشغيل'); ct.end('ok'); return; }
    rebootToApply.add(this.host);
    this.log('cell-lock needs reboot');
    await this.rebootAndWait();
    ct.end(await this.cellService(ct));
    } catch (e) {
      ct.note(String((e as any)?.message ?? e));
      ct.end('no-answer');
      throw e;
    } finally { this.ct = null; }
  }

  /** الخلية الأصلية: من اللقطة أول، وإلا المحفوظة لهالراوتر — بس للموديلات الآمنة */
  private homeOf(d: ZteLockData | null): { pci: string; earfcn: string } | null {
    if (!this.safeCell()) return null;
    if (d?._home_pci && d._home_earfcn) return { pci: d._home_pci, earfcn: d._home_earfcn };
    return HOME_CELL.get(this.host) ?? null;
  }
  private homeNr(): string | null { return this.profile?.cellTrial && this.trial.on ? this.trial.homeNr ?? null : null; }
  private async relockHomeNr(): Promise<string> {
    this.log('cell-lock: NR unlock refused → relock home', this.homeNr());
    return this.act({ goformId: 'NR5G_LOCK_CELL_SET', nr5g_cell_lock: this.homeNr()! });
  }
  private async relockHome(h: { pci: string; earfcn: string }): Promise<string> {
    this.log('cell-lock: unlock refused → relock home', h.pci, h.earfcn);
    return this.act({ goformId: 'LTE_LOCK_CELL_SET', lte_pci_lock: h.pci, lte_earfcn_lock: h.earfcn });
  }

  /**
   * فك تثبيت برج 4G. مجرّب حي على MU5001 (١٨ أكتوبر): الفاضي يرد failure وما يفك القفل،
   * و0/0 ينقبل بس بعد إعادة التشغيل علق الراوتر بدون خدمة لين ضبط المصنع — فشلناه (٤ ديسمبر).
   * أهم شي: **لو ما فيه قفل ما نرسل شي** — ليلة ١٧ أكتوبر «رجّع الإشارة» أرسل 0/0 لراوتر نظيف وعلّقه.
   */
  /** سجل العملية الحالية (تثبيت/فك خلية) — ينرسل بسطر واحد (zte/cellLog.ts) */
  private ct: CellTrace | null = null;
  private async cellStart(op: 'lock' | 'unlock', tech: string): Promise<CellTrace> {
    const v = await this.get(['wa_inner_version']).catch(() => ({} as Record<string, string>));
    return (this.ct = new CellTrace(op, tech, this.profile?.id ?? '?', (v.wa_inner_version ?? '').slice(0, 40)));
  }
  /** بعد إعادة التشغيل: فيه خدمة؟ (يكتبها في السجل) */
  private async cellService(ct: CellTrace): Promise<CellStage> {
    const s = await this.getSignal().catch(() => null);
    const up = !!s && (s.rsrp !== undefined || s.nrRsrp !== undefined) && !/LIMITED|NO[_ ]?SERVICE|EMERGENCY/i.test(s.network ?? '');
    ct.note(s ? `${up ? 'فيه خدمة' : 'بدون خدمة'} (${s.network ?? '—'} · ${s.pci ?? '—'}/${s.earfcn ?? '—'})` : 'الراوتر ما يرد');
    return up ? 'ok' : s ? 'no-service' : 'no-answer';
  }
  private async readCell(tech: 'LTE' | 'NR'): Promise<string> {
    const r = await this.get(['lte_pci_lock', 'lte_earfcn_lock', 'nr5g_cell_lock']);
    return tech === 'NR' ? nrCell(r) : lteCell(r);
  }
  /** الراوتر يحدّث خانات القفل بعد لحظة من success (تجربة ٠٢:٣٣) ← نقرا لين ٨ث */
  private async waitCell(tech: 'LTE' | 'NR', want: (v: string) => boolean): Promise<string> {
    let v = '؟';
    for (let i = 0; i < 5; i++) {
      if (i) await sleep(2000);
      v = await this.readCell(tech).catch(() => '؟');
      if (v !== '؟' && want(v)) break;
    }
    return v;
  }
  private async officialUnlock(tech: 'LTE' | 'NR'): Promise<string> {
    const out = await this.act(tech === 'NR'
      ? { goformId: 'NR5G_LOCK_CELL_SET', nr5g_cell_lock: '1,1,1,1' }
      : { goformId: 'LTE_LOCK_CELL_SET', lte_pci_lock: '1', lte_earfcn_lock: '1' }, { noAdCycle: true });
    if (!/success/i.test(out)) { this.ct?.note(`فك ${tech} انرفض: ${out || 'بدون رد'}`); return out || '{"result":"failure"}'; }
    const v = await this.waitCell(tech, x => x === 'off');
    this.ct?.note(`فك ${tech} انقبل ← يقرا ${v}`);
    if (v !== 'off') return '{"result":"failure","why":"still locked"}';
    rebootToApply.add(this.host);   // صفحته تطبّق الفك بإعادة التشغيل
    return out;
  }
  private async clearLteCell(): Promise<string> {
    const cur = await this.get(['lte_pci_lock', 'lte_earfcn_lock']).catch(() => null);
    const v = (x?: string) => (x ?? '').trim();
    if (cur && !v(cur.lte_earfcn_lock) && !v(cur.lte_pci_lock)) return '{"result":"success"}';
    if (cur && v(cur.lte_earfcn_lock) === '1' && v(cur.lte_pci_lock) === '1') return '{"result":"success"}';
    if (cur && v(cur.lte_earfcn_lock) === '0' && v(cur.lte_pci_lock) === '0') return '{"result":"success"}';
    if (cur && OFFICIAL_UNLOCK_LTE.has(this.profile?.id ?? '')) return this.officialUnlock('LTE');
    // ٤ ديسمبر: الراوتر غير المثبّت يرد بالخانات فاضية (MU5001 · MC801A — طول الرد ٦٠)، فـ 0/0 مو «فك» —
    // غالباً تثبيت على خلية PCI 0 / EARFCN 0 اللي ما لها وجود ← «بدون خدمة» لين ضبط المصنع (MU5001 حسن ١٨–١٩ أكتوبر).
    // ما نرسله أبداً: لو الفاضي انرفض نرجّع الرفض كما هو.
    return this.act({ goformId: 'LTE_LOCK_CELL_SET', lte_pci_lock: '', lte_earfcn_lock: '' });
  }
  private async clearNrCell(): Promise<string> {
    const cur = await this.get(['nr5g_cell_lock']).catch(() => null);
    const f = (cur?.nr5g_cell_lock ?? '').split(',').map(x => x.trim());
    if (cur && (!f[0] || f.every(x => !x || x === '0') || f.every(x => x === '1'))) return '{"result":"success"}';
    if (cur && OFFICIAL_UNLOCK_NR.has(this.profile?.id ?? '')) return this.officialUnlock('NR');
    // نفس سبب 4G: «0,0,0,0» ممكن ينقبل كتثبيت على خلية ما لها وجود — ما نرسله
    return this.act({ goformId: 'NR5G_LOCK_CELL_SET', nr5g_cell_lock: '' });
  }

  async unlockCell(tech?: 'LTE' | 'NR'): Promise<void> {
    await this.ensure();
    // U30: أمر وحيد يفك الكل (UNLOCK_ALL_CELL) وصفحته تعيد التشغيل بعده
    if (await this.isU30()) { if (await u30UnlockAll(this.io())) await this.rebootAndWait(); return; }
    const had = (await this.getCellLocks().catch(() => [] as CellLockState[])).filter(h => !tech || h.tech === tech);
    const ct = had.length ? await this.cellStart('unlock', had.map(h => (h.tech === 'NR' ? '5G' : '4G')).join('+')) : null;
    ct?.note(`قبل ${had.map(h => `${h.pci}/${h.arfcn}`).join(' ')}`);
    let home = false;
    let o1 = '', o2 = '';
    try {
    if (!tech || tech === 'LTE') o1 = await this.clearLteCell();
    if (!tech || tech === 'NR') o2 = await this.clearNrCell().catch(() => '');
    // التثبيت الآمن: الراوتر رفض الفك ← نرجّعه على خليته الأصلية لو نعرفها
    if ((!tech || tech === 'LTE') && !/success/i.test(o1) && had.some(h => h.tech === 'LTE')) {
      const h = this.homeOf(null);
      if (h) { o1 = await this.relockHome(h); home = true; ct?.note(`رجّعناه مثبّت على خليته ${h.pci}/${h.earfcn}`); }
    }
    if ((!tech || tech === 'NR') && !/success/i.test(o2) && this.homeNr() && had.some(h => h.tech === 'NR')) { o2 = await this.relockHomeNr(); home = true; ct?.note('رجّعناه على خلية 5G الأصلية'); }
    // كل تقنية كانت مثبّتة لازم تنفك — قبل: رفض 4G و5G نظيف = «تم»، فيبقى مثبّت والتطبيق ما يدري (٢٧ ديسمبر)
    const bad = had.length
      ? had.some(h => !/success/i.test(h.tech === 'NR' ? o2 : o1))
      : !/success/i.test(o1) && !/success/i.test(o2);
    if (bad) {
      // تقنية انفكت والثانية لا ← اللي انفك يحتاج إعادة التشغيل عشان يتطبّق
      const part = had.some(h => /success/i.test(h.tech === 'NR' ? o2 : o1));
      if (part && rebootToApply.has(this.host)) await this.rebootAndWait();
      ct?.end('refused');
      throw this.rejected('فك التثبيت', had.some(h => h.tech !== 'NR' && !/success/i.test(o1)) ? o1 : o2);
    }
    if (had.length && rebootToApply.has(this.host)) await this.rebootAndWait();
    if (ct) { const s = await this.cellService(ct); ct.end(home && s === 'ok' ? 'home' : s); }
    } catch (e) {
      ct?.note(String((e as any)?.message ?? e));
      ct?.end('no-answer');
      throw e;
    } finally { this.ct = null; }
  }

  async reboot(): Promise<void> {
    await this.ensure();
    // أجهزة G5 (MC801A Pro…): التغييرات كلها عبر ubus
    const ng = await this.ubusFirst();
    if (ng) { try { await ng.reboot(); return; } catch (e) { this.log('ubus reboot failed → goform', (e as any)?.message); } }
    await this.post({ goformId: 'REBOOT_DEVICE' });
  }
  async reconnectData(opts?: { holdSecs?: number }): Promise<void> {
    await this.ensure();
    await this.g5Guard('آي بي جديد');
    const off = await this.act({ goformId: 'DISCONNECT_NETWORK' }, { noAdCycle: true });
    // الرفض هنا = الراوتر ما يسمح بقطع الاتصال اليدوي (وضع الاتصال/الشبكة عنده) — ما انقطع شي.
    // noChange ← «آي بي جديد» يروح لإعادة التشغيل بدل ما يطيح برسالة «يرفض كل الأوامر»
    if (!/success/i.test(off)) {
      const e = noChange(`راوترك ما يسمح بقطع الاتصال اليدوي من التطبيق — ما انقطع شي (${(off || 'بدون رد').replace(/\s+/g, ' ').slice(0, 60)})`);
      (e as any).quickUnsupported = true;
      throw e;
    }
    // ننتظر الجلسة تنقطع فعلاً، ونخليها مقطوعة شوي عشان الشركة تفك الآي بي
    for (let i = 0; i < 6; i++) {
      await sleep(2000);
      const r = await this.get(['ppp_status']).catch(() => ({} as Record<string, string>));
      if (/disconnected/i.test(r.ppp_status || '')) break;
    }
    await sleep((opts?.holdSecs ?? 10) * 1000);
    const on = await this.act({ goformId: 'CONNECT_NETWORK' }, { noAdCycle: true });
    if (!/success/i.test(on)) throw this.rejected('إرجاع الاتصال', on);
  }

  // ───── DNS داخل ملف الـ APN (./apnDns) ─────
  blockDevice?: (mac: string, block: boolean, name?: string) => Promise<void>;
  getBlockedDevices?: () => Promise<ConnectedDevice[]>;
  /**
   * قائمة الواي فاي السوداء — MU5001 (١٩ ديسمبر، من كود صفحته wifi/mac_filter.js + service.js):
   *   قراءة cmd=ACL_mode,wifi_mac_black_list,wifi_hostname_black_list,user_ip_addr (multi_data)
   *   كتابة goformId=WIFI_MAC_FILTER · ACL_mode=macFilteringMode="2" (الحظر) · القوائم بـ «;» · الحد ٣٢
   * الصفحة نفسها ترفض حظر جهازك (user_ip_addr). الحظر للواي فاي بس — جهاز بالكيبل ما يتأثر.
   * لو صارت القائمة فاضية نخلي الوضع "2" بقائمة فاضية (ما نخمّن قيمة «طافي»).
   */
  private async zteMacFilter() {
    const r = await this.get(['ACL_mode', 'wifi_mac_black_list', 'wifi_hostname_black_list', 'user_ip_addr']);
    const macs = (r.wifi_mac_black_list ?? '').split(';').map(x => x.trim().toUpperCase()).filter(Boolean);
    const names = (r.wifi_hostname_black_list ?? '').split(';');
    return { mode: r.ACL_mode ?? '', me: r.user_ip_addr ?? '', list: macs.map((mac, i) => ({ mac, name: names[i] ?? '' })) };
  }
  private async zteBlocked(): Promise<ConnectedDevice[]> {
    await this.ensure();
    const f = await this.zteMacFilter();
    return f.mode === '2' ? f.list.map(x => ({ mac: x.mac, name: x.name || undefined, blocked: true })) : [];
  }
  private async zteBlock(mac: string, block: boolean, name = ''): Promise<void> {
    await this.ensure();
    const f = await this.zteMacFilter();
    if (f.mode === '1') throw noChange('فلتر الواي فاي في راوترك على «المسموح بس» — غيّره من صفحة الراوتر أول. ما غيّرنا شي.');
    const target = mac.toUpperCase();
    let list = (f.mode === '2' ? f.list : []).filter(x => x.mac !== target);
    if (block) {
      const me = f.me && (await this.getDevices().catch(() => [] as ConnectedDevice[])).find(d => d.ip === f.me);
      if (me && me.mac.toUpperCase() === target) throw noChange('هذا جوالك — ما نقدر نوقفه وأنت متصل منه.');
      if (list.length >= 32) throw noChange('وصلت الحد: ٣٢ جهاز موقوف في الراوتر.');
      list = [...list, { mac: target, name: (name || target).replace(/[;,]/g, ' ').slice(0, 32) }];
    }
    await this.act({
      goformId: 'WIFI_MAC_FILTER', ACL_mode: '2', macFilteringMode: '2',
      wifi_hostname_black_list: list.map(x => x.name || x.mac).join(';'),
      wifi_mac_black_list: list.map(x => x.mac).join(';'),
    });
    const after = await this.zteMacFilter();
    const has = after.mode === '2' && after.list.some(x => x.mac === target);
    if (has !== block) throw new Error(block ? 'الراوتر ما حفظ إيقاف الجهاز' : 'الراوتر ما رجّع النت للجهاز');
  }
  getDns?: () => Promise<DnsConfig>;
  setDns?: (c: DnsConfig) => Promise<void>;
  private async apnState(): Promise<ZteApnState> { return readApnState(await this.get(APN_FIELDS)); }
  private async zteGetDns(): Promise<DnsConfig> {
    await this.ensure();
    const st = await this.apnState();
    return { ...dnsOf(st.mode === 'manual' ? st.list.find(a => a.name === st.current) : null), cutsNet: true };
  }
  private async dataOff(): Promise<void> {
    const out = await this.act({ goformId: 'DISCONNECT_NETWORK' }, { noAdCycle: true });
    if (!/success/i.test(out)) throw new Error('الراوتر ما قبل قطع الاتصال');
    for (let i = 0; i < 8; i++) {
      await sleep(1500);
      const r = await this.get(['ppp_status']).catch(() => ({} as Record<string, string>));
      if (/disconnected/i.test(r.ppp_status || '')) return;
    }
    throw new Error('الراوتر ما قطع الاتصال');
  }
  /** يرجّع النت ويتأكد إنه اتصل (لين ٤٥ ثانية) */
  private async dataOn(): Promise<boolean> {
    for (let i = 0; i < 2; i++) {
      const out = await this.act({ goformId: 'CONNECT_NETWORK' }, { noAdCycle: true }).catch(() => '');
      if (/success/i.test(out)) break;
      await sleep(2000);
    }
    for (let i = 0; i < 15; i++) {
      await sleep(3000);
      const r = await this.get(['ppp_status']).catch(() => ({} as Record<string, string>));
      if (/connected/i.test(r.ppp_status || '') && !/disconnected/i.test(r.ppp_status || '')) return true;
    }
    return false;
  }
  private async zteSetDns(cfg: DnsConfig): Promise<void> {
    await this.ensure();
    const want = { manual: cfg.manual, primary: cfg.primary?.trim(), secondary: cfg.secondary?.trim() };
    const st = await this.apnState().catch(e => { throw markNoChange(e); });
    const cur = st.mode === 'manual' ? st.list.find(a => a.name === st.current) : undefined;
    const v6Of = (a: ZteApn) => st.v6.find(x => x.name === a.name);
    const save = async (a: ZteApn, i: number, d: DnsConfig) => {
      const out = await this.act(saveBody(a, i, d, v6Of(a)));
      if (!/success/i.test(out)) throw this.rejected('حفظ DNS', out);
      const now = dnsOf((await this.apnState()).list.find(x => x.name === a.name)) as DnsConfig;
      return now.manual === d.manual && (!d.manual || now.primary === d.primary);
    };
    if (st.mode === 'manual') {
      if (!cur?.apn) throw noChange('ما قدرنا نقرأ ملف الاتصال (APN) من راوترك — ما غيّرنا شي');
      // ملفنا احنا ← «تلقائي» = نرجّع الراوتر على APN التلقائي ونحذف ملفنا
      if (!want.manual && cur.name === DNS_PROFILE) {
        await this.dataOff().catch(e => { throw markNoChange(e); });
        const out = await this.act(defaultBody('auto')).catch(() => '');
        const up = await this.dataOn();
        if (!/success/i.test(out)) throw this.rejected('الرجوع للتلقائي', out);
        const i = (await this.apnState()).list.findIndex(a => a.name === DNS_PROFILE);
        if (i >= 0) await this.act(deleteBody(i)).catch(() => '');
        if (!up) throw new Error('رجعنا للتلقائي، بس النت للحين ما رجع — انتظر دقيقة أو أعد تشغيل الراوتر');
        return;
      }
      if (cur.pdp === 'IPv6') throw noChange('اتصالك IPv6 بس — ما نقدر نغيّر DNS عليه');
      const i = st.list.indexOf(cur), old = dnsOf(cur) as DnsConfig;
      if (!(await save(cur, i, want))) throw noChange('راوترك ما يحفظ DNS يدوي — ما تغيّر شي');
      try { await this.dataOff(); } catch (e) { await save(cur, i, old).catch(() => false); await this.dataOn(); throw e; }
      if (await this.dataOn()) return;
      await save(cur, i, old).catch(() => false);
      await this.dataOff().catch(() => {});
      await this.dataOn();
      throw new Error('النت ما رجع مع DNS الجديد، فرجّعنا الإعداد السابق');
    }
    if (!want.manual) return; // أصلاً تلقائي
    const base = st.auto[0];
    if (!base?.apn) throw noChange('الراوتر على APN تلقائي وما عطانا اسمه — ما غيّرنا شي');
    if (base.pdp === 'IPv6') throw noChange('اتصالك IPv6 بس — ما نقدر نغيّر DNS عليه');
    const had = st.list.findIndex(a => a.name === DNS_PROFILE);
    const i = had >= 0 ? had : st.list.length;
    if (i >= MAX_APN) throw noChange('ملفات APN في راوترك ممتلئة — احذف واحد من صفحة الراوتر');
    const prof: ZteApn = { ...base, name: DNS_PROFILE };
    const drop = async () => { const k = (await this.apnState()).list.findIndex(a => a.name === DNS_PROFILE); if (k >= 0) await this.act(deleteBody(k)); };
    if (!(await save(prof, i, want))) { await drop().catch(() => {}); throw noChange('راوترك ما يحفظ DNS يدوي — ما تغيّر شي'); }
    try { await this.dataOff(); } catch (e) { await this.dataOn(); await drop().catch(() => {}); throw e; }
    const out = await this.act(defaultBody('manual', i, prof.pdp)).catch(() => '');
    if (/success/i.test(out) && await this.dataOn()) return;
    // ما اتصل ← نرجّع التلقائي
    await this.dataOff().catch(() => {});
    await this.act(defaultBody('auto')).catch(() => '');
    const back = await this.dataOn();
    await drop().catch(() => {});
    throw new Error(back ? 'النت ما اتصل مع DNS الجديد، فرجّعنا الإعداد السابق' : 'النت ما رجع للحين — أعد تشغيل الراوتر (الإعداد رجع تلقائي)');
  }

  // ───── قنوات الواي فاي ─────
  /** من وين جات القنوات: ap = queryAccessPointInfo (MU5001…)، legacy = حقل Channel القديم */
  private wifiSrc: 'ap' | 'legacy' | null = null;
  private static readonly WIFI_FIELDS = ['Channel', 'wifi_band', 'WirelessMode', 'CountryCode', 'HT_MCS', 'wifi_11n_cap'];
  private static readonly WIFI5_FIELDS = ['m_Channel', 'Channel_5G', 'channel_5g', 'wifi_5g_channel'];

  async getWifiRadios(): Promise<WifiRadio[]> {
    await this.ensure();
    // الموديلات الجديدة (MU5001…): القنوات في queryAccessPointInfo لكل شريحة
    let fresh = await zteRadios(this.io()).catch(() => []);
    // بعد تغيير القناة بعض الأجهزة ترد بقائمة فاضية لين ندخل من جديد (تقرير MU5001: len=27 لدقايق)
    if (!fresh.length && this.wifiSrc === 'ap' && this.password) {
      try { await this.login(this.host, '', this.password, { fresh: true }); } catch {}
      fresh = await zteRadios(this.io()).catch(() => []);
    }
    if (fresh.length) { this.wifiSrc = 'ap'; return fresh; }
    if (this.wifiSrc === 'ap') throw new Error('الراوتر ما رد على إعدادات الواي فاي — غالباً الواي فاي يعيد التشغيل. جرّب بعد ثواني.');
    this.wifiSrc = 'legacy';
    const r = await this.get(ZteDriver.WIFI_FIELDS).catch(() => ({} as Record<string, string>));
    const out: WifiRadio[] = [];
    const ch = (r.Channel ?? '').trim();
    if (/^\d{1,3}$/.test(ch)) {
      const five = /^a$|5/i.test(r.wifi_band ?? '') || Number(ch) >= 36;
      out.push({ band: five ? '5' : '2.4', channel: ch, writable: true });
    }
    // بعض الموديلات ثنائية النطاق تحط قناة الـ5 في حقل ثاني — نعرضها بس (الكتابة غير مؤكدة)
    const r5 = await this.get(ZteDriver.WIFI5_FIELDS).catch(() => ({} as Record<string, string>));
    const v5 = ZteDriver.WIFI5_FIELDS.map(k => (r5[k] ?? '').trim()).find(v => /^\d{1,3}$/.test(v));
    if (v5 && !out.some(o => o.band === '5')) out.push({ band: '5', channel: v5, writable: false });
    return out;
  }

  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    await this.ensure();
    // الواي فاي ممكن يكون يعيد التشغيل من تغيير قبل (أثناء «دوّر على أنظف قناة») — نعيد القراءة شوي
    // قبل ما نقرر إن الراوتر من النوع القديم (كان يطلع «ما يسمح نغيّر قناة هذا النطاق» بالغلط على MU5001)
    for (let i = 0; i < (this.wifiSrc === 'legacy' ? 1 : 4); i++) {
      if ((await zteRadios(this.io()).catch(() => [])).length) { this.wifiSrc = 'ap'; return zteSetChannel(this.io(), band, channel); }
      if (this.wifiSrc !== 'legacy') {
        // المحاولة الثانية: دخول جديد (القائمة الفاضية غالباً جلسة انتهت بعد إعادة تشغيل الواي فاي)
        if (i === 1 && this.password) { try { await this.login(this.host, '', this.password, { fresh: true }); } catch {} }
        await sleep(2500);
      }
    }
    if (this.wifiSrc === 'ap') throw new Error('الراوتر ما رد على إعدادات الواي فاي — غالباً الواي فاي يعيد التشغيل.');
    const r = await this.get(ZteDriver.WIFI_FIELDS);
    const five = /^a$|5/i.test(r.wifi_band ?? '') || Number(r.Channel) >= 36;
    if ((band === '5') !== five) throw new Error('هذا الراوتر ما يسمح نغيّر قناة هذا النطاق من التطبيق');
    const out = await this.act({
      goformId: 'SET_WIFI_INFO',
      wifiMode: r.WirelessMode || '4',
      countryCode: r.CountryCode || 'SA',
      selectedChannel: channel,
      abg_rate: r.HT_MCS || '0',
      wifi_band: r.wifi_band || 'b',
      wifi_11n_cap: r.wifi_11n_cap || '1',
    });
    if (!/success/i.test(out)) throw this.rejected('تغيير القناة', out);
  }

  /** فصل كامل عن البرج (وضع الطيران LOW_POWER ثم ONLINE) — الشركة تفك الآي بي مثل إعادة التشغيل */
  /**
   * فصل كامل عن البرج ورجوع (مثل الطفي) عشان الشركة تفك الآي بي.
   * ١) وضع الطيران — بعض الأجهزة ترد «failure» وهي طبّقته، فنتأكد بالقراءة مو بالرد.
   * ٢) ما اشتغل؟ نحوّل وضع الشبكة مؤقتاً لوضع ما فيه خدمة عندنا (3G فقط / 5G SA فقط) ونرجّعه.
   */
  async reattach(holdSecs = 12) {
    await this.ensure();
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
    const read = (f: string[]) => this.get(f).catch(() => ({} as Record<string, string>));

    // ١) وضع الطيران
    const off = await this.act({ goformId: 'WAN_OPERATE_MODE_SET', operate_mode: 'LOW_POWER' }).catch(() => '');
    let flight = /success/i.test(off);
    for (let i = 0; i < 4 && !flight; i++) {
      await wait(1500);
      const r = await read(['operate_mode', 'network_type', 'ppp_status']);
      flight = /LOW_POWER|OFFLINE/i.test(r.operate_mode || '') || /^(no ?service|limited|airplane)/i.test(r.network_type || '');
    }
    if (flight) {
      try {
        await wait(holdSecs * 1000);
      } finally {
        let ok = false;
        for (let i = 0; i < 5 && !ok; i++) {
          await this.act({ goformId: 'WAN_OPERATE_MODE_SET', operate_mode: 'ONLINE' }).catch(() => '');
          await wait(2000);
          const r = await read(['operate_mode', 'network_type']);
          // لو الراوتر ما يعطي operate_mode: نحكم من نوع الشبكة (مو «بلا خدمة»)
          ok = r.operate_mode ? /ONLINE/i.test(r.operate_mode) : !!r.network_type && !/no ?service|limited|airplane/i.test(r.network_type);
        }
        if (!ok) throw new Error('ما قدرنا نطلّع الراوتر من وضع الطيران — أعد تشغيله');
      }
      return;
    }

    // ٢) تبديل وضع الشبكة مؤقتاً
    const orig = ((await read(['net_select'])).net_select || '').trim();
    if (!orig) throw this.rejected('الفصل عن البرج', off);
    this.reattachOrig = orig;
    let switched = '';
    for (const temp of ['Only_WCDMA', 'Only_5G']) {
      if (temp === orig) continue;
      await this.putMode(temp).catch(() => '');
      await wait(1500);
      if (((await read(['net_select'])).net_select || '').trim() === temp) { switched = temp; break; }
    }
    if (!switched) throw this.rejected('الفصل عن البرج', off);
    try {
      await wait(holdSecs * 1000);
    } finally {
      let ok = false;
      for (let i = 0; i < 5 && !ok; i++) {
        await this.putMode(orig).catch(() => '');
        await wait(2000);
        ok = ((await read(['net_select'])).net_select || '').trim() === orig;
      }
      if (!ok) throw new Error('ما قدرنا نرجّع وضع الشبكة — اضغط «رجّع الإشارة» من صفحة الراوتر');
      this.reattachOrig = '';
    }
  }

  private reattachOrig = '';

  // ───── فحص المكان (الموقع المقترح) — نفس أوامر صفحة الراوتر ─────
  async placeCheckStart() {
    await this.ensure();
    let out = await this.act({ goformId: 'SIGNAL_QUALITY_DETECT_START' });
    // «failure» = غالباً فحص قديم ما خلص (طلعت من الشاشة وهو شغال، أو انفتح من صفحة الراوتر) — نلغيه ونعيد مرة
    if (!/success/i.test(out)) {
      await this.act({ goformId: 'SIGNAL_QUALITY_DETECT_CANCEL' }).catch(() => '');
      await new Promise(r => setTimeout(r, 2500));
      out = await this.act({ goformId: 'SIGNAL_QUALITY_DETECT_START' });
    }
    if (!/success/i.test(out)) throw this.rejected('فحص المكان', out);
  }
  async placeCheckStatus() {
    await this.ensure();
    const r = await this.get(['signal_detect_progress', 'signal_detect_quality']);
    const step = parseInt(r.signal_detect_progress ?? '', 10);
    const q = parseInt(r.signal_detect_quality ?? '', 10);
    return {
      step: Number.isFinite(step) ? step : 0,
      quality: step === 4 && q >= 1 && q <= 4 ? q : undefined,
    };
  }
  async placeCheckCancel() {
    await this.ensure();
    await this.act({ goformId: 'SIGNAL_QUALITY_DETECT_CANCEL' }).catch(() => '');
  }

  /** إنقاذ بعد الفصل: نطلّعه من وضع الطيران ونرجّع وضع الشبكة لو بقى على وضع مؤقت (3G فقط / 5G فقط) */
  async wakeRadio() {
    await this.ensure();
    await this.act({ goformId: 'WAN_OPERATE_MODE_SET', operate_mode: 'ONLINE' }).catch(() => '');
    const cur = ((await this.get(['net_select']).catch(() => ({} as Record<string, string>))).net_select || '').trim();
    const want = this.reattachOrig && this.reattachOrig !== cur ? this.reattachOrig
      : /WCDMA|GSM/i.test(cur) && !/LTE|5G/i.test(cur) ? CODE_TO_ZTE['0803'] : '';
    if (want) await this.putMode(want).catch(() => '');
    this.reattachOrig = '';
  }

  // ───── مركز التحكم ─────
  // ─── ZTE U30 Pro (zte/u30.ts) — يمر هنا بس لو الموديل u30Pro ───
  private async isU30(): Promise<boolean> { return (await this.identify())?.cmdSet === 'u30'; }
  private async u30BandConfig(): Promise<BandConfig> {
    const io = this.io();
    const [cur, sup] = [await u30ReadLock(io), await u30Supported(io)];
    const supported = [...new Set([...sup.lte, ...cur.lte])].sort((a, b) => a - b);
    const nrSupported = [...new Set([...sup.nr, ...cur.nr])].sort((a, b) => a - b);
    return {
      supported, locked: u30Locked(cur.lte, sup.lte),
      nrSupported, nrLocked: u30Locked(cur.nr, sup.nr), nrPreferred: nrSupported,
      mode: ZTE_TO_CODE[cur.mode] ?? (cur.mode || 'auto'),
      modes: [
        { value: '00', label: 'تلقائي' },
        { value: '0803', label: '4G + 5G' },
        { value: '03', label: '4G فقط' },
        { value: '08', label: '5G فقط (SA)' },
      ],
    };
  }
  private async u30Restore(u: U30Lock): Promise<void> {
    const io = this.io();
    const cur = await u30ReadLock(io);
    if (u.mode && u.mode !== cur.mode) await this.setNetworkMode(u.mode);
    const changed = await u30SetBands(io, u.lte.length ? u.lte : 'keep', u.nr.length ? u.nr : undefined);
    if (changed) await this.rebootAndWait();
    let left = u30Diff({ ...u, lte: u.lte.length ? u.lte : cur.lte, nr: u.nr.length ? u.nr : cur.nr }, await u30ReadLock(io));
    for (let i = 0; i < 3 && left.length; i++) {
      await sleep(1500);
      left = u30Diff({ ...u, lte: u.lte.length ? u.lte : cur.lte, nr: u.nr.length ? u.nr : cur.nr }, await u30ReadLock(io));
    }
    if (left.length) throw restoreMismatch(left);
  }
  private async u30RestoreAll(baseline: Record<string, string> | null): Promise<void> {
    const io = this.io();
    let changed = await u30UnlockAll(io).catch(e => { this.log('u30 unlock', (e as any)?.message); return false; });
    const lte = (baseline?.u30_lte || '').split(',').map(Number).filter(Boolean);
    const nr = (baseline?.u30_nr || '').split(',').map(Number).filter(Boolean);
    // الأصلي لو نعرفه، وإلا كل المدعوم ([] = الكل)
    if (await u30SetBands(io, lte, nr)) changed = true;
    const origMode = (baseline?.net_select || '').trim();
    const mode = origMode && !/^WL|WCDMA|GSM/i.test(origMode) ? origMode : CODE_TO_ZTE['0803'];
    try { await this.putMode(mode); } catch {}
    if (changed) await this.rebootAndWait();
  }

  private io(): ZteIo {
    return { get: f => this.get(f), getRaw: f => this.getRaw(f), act: (b, o) => this.act(b, o) };
  }
  /** «مزايا تجريبية» — أولوية السرعة · تبديل الأنتنا · اختيار الشبكة (zte/labs.ts) */
  private labs?: ZteLabs;
  private lab(): ZteLabs {
    return this.labs ??= new ZteLabs({ get: f => this.get(f), act: b => this.act(b) }, () => this.getDevices());
  }
  async getLabs(): Promise<LabItem[]> {
    await this.ensure();
    const list = await this.lab().list();
    if (this.profile?.g5cPage) list.push(...await g5cLabs(this.io(), () => this.getDevices()));
    if (devLab.zteDns && this.profile?.id === 'mu5001') {
      list.unshift({
        id: UNLOCK_TEST_ID, group: 'تجربة المطوّر', kind: 'action', cmd: 'LTE_LOCK_CELL_SET 1/1',
        title: 'تجربة أمر فك الخلية',
        desc: 'نثبّت على خليتك الحالية، ونرسل أمر الفك الرسمي، ونتأكد إنه انفك. تاخذ ٥ إلى ١٠ دقايق، والراوتر يعيد التشغيل مرتين.',
        confirm: 'النت بينقطع ٥ إلى ١٠ دقايق. خل جوالك على واي فاي الراوتر والتطبيق مفتوح.\n\nلو فشل الأمر ممكن يحتاج الراوتر ضبط مصنع. خل كلمة الملصق وإعدادات الشبكة (APN) عندك. نكمل؟',
      });
    }
    if (this.profile?.cellTrial) {
      const on = this.trial.on;
      list.push({
        id: 'cell-trial', group: 'تثبيت الخلية', kind: 'toggle', cmd: 'LTE_LOCK_CELL_SET', value: on ? '1' : '0',
        title: 'تثبيت الخلية 4G و5G (تجربة)',
        desc: OFFICIAL_UNLOCK_LTE.has(this.profile.id)
          ? 'التثبيت والفك من صفحة راوترك نفسه. جديدة على موديلك: كل تثبيت أو فك يعيد تشغيل الراوتر (دقيقة إلى دقيقتين)، والنتيجة توصلنا تلقائي.'
          : 'مجرّب على MU5001 بس، وما انجرّب على راوترك. نحفظ خليتك الحالية ونرجّعه لها لو رفض الفك.',
        confirm: on ? undefined : 'تنبيه: لو علّق الراوتر «بدون خدمة» ممكن يحتاج ضبط مصنع، وإعداداته تنمسح. خل كلمة الملصق وإعدادات الشبكة (APN) عندك قبل. نكمل؟',
      });
    }
    return list;
  }
  async runLab(id: string, value?: string, prefer?: string) {
    await this.ensure();
    if (id === UNLOCK_TEST_ID) {
      if (!devLab.zteDns || this.profile?.id !== 'mu5001') throw noChange('التجربة لراوتر MU5001 على جوال المطوّر بس.');
      const x = await runUnlockTest({
        get: f => this.get(f), act: b => this.act(b), reboot: () => this.rebootAndWait(true),
        now: async () => {
          const s = await this.getSignal();
          return {
            // نفس نمط isNoService (utils/signal) — ما نستورده هنا لأنه يجرّ الواجهة للدرايفر
            up: s.rsrp !== undefined && !/LIMITED|NO[_ ]?SERVICE|EMERGENCY/i.test(s.network ?? ''),
            pci: String(parsePci(s.pci) ?? s.pci ?? '').trim(), earfcn: String(s.earfcn ?? '').trim(),
          };
        },
        bandsOf: m => bandsFromMask(m), maskOf: b => maskFromBands(b), bandOfEarfcn: e => lteBandOf(num(e)),
        allBands: () => this.baseLte() ?? DEFAULT_LTE,
        sleep: async ms => { await sleep(ms); }, clock: () => Date.now(), log: s => diag(s),
      }, i => devLab.onStep?.(i), (m, x) => devLab.onNote?.(m, x));
      return `${x.msg}\n${x.trace}`;
    }
    if (id === 'cell-trial' && this.profile?.cellTrial) return this.setTrial(value === '1');
    if (this.profile?.g5cPage) { const m = await g5cRunLab(this.io(), () => this.getDevices(), id, value); if (m) return m; }
    await this.g5Guard(id);
    return this.lab().run(id, value, prefer);
  }
  async getExtras() {
    await this.ensure();
    const ex = await zteExtras(this.io());
    // حجب المواقع بنظام ثاني (MC801A) ← ما نعرض البطاقة أصلاً
    const prof = await this.identify().catch(() => null);
    if (prof?.noUrlFilter) delete ex.urlBlocks;
    if (prof?.g5cPage) ex.ledNight = await g5cLed(this.io());
    // MC801A: config.js حق الموديل WIFI_SLEEP_SUPPORT:!1 — الصفحة تخفيها والراوتر يرد failure (٩ أخطاء control ٢٦–٢٨ نوفمبر)
    if (prof?.noWifiSleep) delete ex.wifiSleep;
    return ex;
  }
  /** أكواد USSD من شريحة الراوتر (الرصيد والشحن) — USSD_PROCESS مثل الصفحة (zte/ussd.ts). لسا ما انجرّب ميداني. */
  async ussd(code: string): Promise<string> { await this.ensure(); return zteUssd(this.io(), code); }
  async setUpnp(on: boolean) { await this.ensure(); return zteSetUpnp(this.io(), on); }
  async setDmz(on: boolean, ip: string) { await this.ensure(); return zteSetDmz(this.io(), on, ip); }
  async setLedNight(on: boolean, start: string, end: string) {
    await this.ensure();
    return this.profile?.g5cPage ? g5cSetLed(this.io(), on, start, end) : zteSetLedNight(this.io(), on, start, end);
  }
  async setBandOn(band: '2.4' | '5', on: boolean) { await this.ensure(); return zteSetBandOn(this.io(), band, on); }
  async setGuest(on: boolean, offHours: number) { await this.ensure(); return zteSetGuest(this.io(), on, offHours); }
  async setUrlBlocks(list: { url: string; macs: string[] }[]) {
    await this.ensure();
    if ((await this.identify())?.noUrlFilter) {
      throw noChange('راوترك يحجب المواقع بطريقة ثانية (قائمة مواقع مسموحة) — لسا ما أضفناها للتطبيق. ما غيّرنا شي.');
    }
    return zteSetUrlBlocks(this.io(), list);
  }
  async setAutoRecover(on: boolean) { await this.ensure(); return zteSetAutoRecover(this.io(), on); }
  async setWifiNames(names: { index: string; name: string }[], password?: string) { await this.ensure(); return zteSetWifiNames(this.io(), names, password); }
  async factoryReset() { await this.ensure(); return zteFactoryReset(this.io()); }
  async setWifiSleep(mins: number) { await this.ensure(); return zteSetWifiSleep(this.io(), mins); }

  // ═══ الرسائل SMS ═══
  // tag: 0 = مقروءة، 1 = جديدة (موثّق)، 2/3 = مرسلة (حسب واجهة ZTE — يحتاج تأكيد على كل فيرموير)
  async listSms(box: 'inbox' | 'sent' = 'inbox'): Promise<SmsMessage[]> {
    await this.ensure();
    const url = this.base() + '/goform/goform_get_cmd_process?isTest=false&cmd=sms_data_total' +
      '&page=0&data_per_page=200&mem_store=1&tags=10&order_by=order+by+id+desc&_=' + Date.now();
    const res = await http(url, { headers: this.headers() });
    let j: { messages?: Record<string, string>[] } | null = null;
    try { j = JSON.parse(await res.text()); } catch { throw new Error('رد غير مفهوم من الراوتر'); }
    const msgs = Array.isArray(j?.messages) ? j!.messages! : [];
    const want = box === 'inbox' ? ['0', '1'] : ['2', '3'];
    return msgs
      .filter(m => want.includes(String(m.tag)))
      .map(m => ({
        index: String(m.id ?? ''),
        phone: String(m.number ?? ''),
        content: fromUcs2Hex(String(m.content ?? '')),
        date: zteSmsDate(String(m.date ?? '')),
        unread: String(m.tag) === '1',
      }))
      .filter(m => m.index);
  }

  async markSmsRead(index: string): Promise<void> {
    await this.ensure();
    const out = await this.act({ goformId: 'SET_MSG_READ', msg_id: index + ';', tag: '0' });
    if (!/success/i.test(out)) throw this.rejected('تعليم الرسالة كمقروءة', out);
  }

  async deleteSms(index: string): Promise<void> {
    await this.ensure();
    const out = await this.act({ goformId: 'DELETE_SMS', msg_id: index + ';', notCallback: 'true' });
    if (!/success/i.test(out)) throw this.rejected('حذف الرسالة', out);
  }

  /**
   * U30 Pro / U30 Air: الصفحة تفاوض مفتاح AES بعد الدخول (web_crt_get ← web_http_enstr_set) وتشفّر رقم ونص الرسالة
   * (و كلمة الواي فاي) بـ AES-256-GCM — ./u30crypto. بدونها SEND_SMS ينرفض.
   */
  private u30Key = '';
  private async u30EnsureKey(): Promise<string> {
    if (this.u30Key) return this.u30Key;
    const r = await this.getRaw('web_crt_get');
    const pem = String((r as any)?.result ?? (r as any)?.crt ?? '').trim();
    if (pem.length < 100) throw new Error('الراوتر ما أعطى مفتاح التشفير (web_crt_get)');
    const { keyHex, enstr } = u30NewKey(pem, await u30Rand());
    const out = await this.act({ goformId: 'web_http_enstr_set', web_enstr: enstr });
    if (!/success/i.test(out)) throw this.rejected('مفتاح التشفير', out);
    this.u30Key = keyHex;
    return keyHex;
  }

  /** بدون إعادة محاولة تلقائية — عشان ما تنرسل الرسالة مرتين */
  async sendSms(phone: string, text: string): Promise<void> {
    await this.ensure();
    if (await this.isU30()) {
      // الرفض هنا = الراوتر ما فك التشفير (ما انرسل شي) ← مفتاح جديد ونعيد مرة وحدة بس
      const rand = await u30Rand();
      for (let i = 0; i < 2; i++) {
        const key = await this.u30EnsureKey();
        const out = await this.post({
          goformId: 'SEND_SMS', notCallback: 'true', Number: u30Enc(key, phone.trim(), rand),
          sms_time: zteSmsNow(), MessageBody: u30Enc(key, ucs2Hex(text), rand), ID: '-1', encode_type: 'UNICODE',
        });
        if (/success/i.test(out)) return;
        if (i === 0) { this.u30Key = ''; continue; }
        throw this.rejected('إرسال الرسالة', out);
      }
    }
    const out = await this.post({
      goformId: 'SEND_SMS', notCallback: 'true', Number: phone.trim(), sms_time: zteSmsNow(),
      MessageBody: ucs2Hex(text), ID: '-1', encode_type: 'UNICODE',
    });
    if (!/success/i.test(out)) throw this.rejected('إرسال الرسالة', out);
  }

  async wifiDebug(): Promise<string> {
    await this.ensure();
    const a = await this.get([...ZteDriver.WIFI_FIELDS, ...ZteDriver.WIFI5_FIELDS, 'SSID1', 'wifi_chip1_ssid1_wifi_coverage']).catch(e => ({ err: String(e?.message ?? e) }));
    // MU5001 وغيره: القنوات في queryAccessPointInfo — نرسل شكله بدون أسماء الشبكات وكلماتها
    const ap = await this.getRaw('queryAccessPointInfo').catch(e => ({ err: String((e as any)?.message ?? e) }));
    const SECRET = /"(SSID\d*|Password|WPAPSK\d*|KeyPassphrase|PreSharedKey|WEPKey\w*|PasswordShow)"\s*:\s*"[^"]*"/gi;
    const clean = JSON.stringify(ap ?? null).replace(SECRET, '"$1":"«محذوف»"');
    // قبل: SSID1 (اسم الشبكة) كان يطلع كما هو في التقرير (تقرير U30 Pro ٢٥ أكتوبر)
    return JSON.stringify(a, null, 1).replace(SECRET, '"$1": "«محذوف»"') + '\n\nqueryAccessPointInfo: ' + clean.slice(0, 3000);
  }
}
