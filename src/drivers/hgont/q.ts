/**
 * هواوي فايبر HG8245Q (واي فاي 5، STC2، فيرموير V3R019C10S395) — أوامر التغيير (٢٨ ديسمبر ٢٠٢٦).
 * من صفحات راوتر عضو (AUTH ‏1228-2226). إعادة التشغيل والأنوار وتشغيل النطاق = نفس x6.ts بالضبط، والمختلف هنا:
 *  • WlanBasic.asp (SubmitForm + AddParaForCover): set.cgi?w=…WifiCoverSetWlanBasic&y=<SSID>&k=<SSID>.PreSharedKey.1
 *    ومعه كل حقول w.* (الأمر نفسه) و y.* — الصفحة ترسلها كاملة دايماً، فنرسلها كاملة بالقيم الحالية.
 *  • WlanAdvance.asp (AddSubmitParam): بدون c1/c2 · 2.4: x,y,r · ‏5: z,x,y,r. القنوات المسموحة من WlanChannel.asp.
 *  • wlanmacfilter.asp: القاعدة بدون اسم جهاز، وحدها ٨ لكل شبكة.
 * ما نرسل z.* (WPS) — نتركه مثل ما هو. أي صفحة مختلفة عن اللي شفناها ← نرفض وما نرسل شي.
 */
import { ctorArgs } from './parse';
import { AdvChange, AdvRow, Band, WlanRow, X6Req, bandOfInst, fixUtf8, instOf } from './x6';

export const isQModel = (m: string) => /^HG8245Q$/i.test((m || '').trim());
export const CHANNEL_PAGE = '/html/amp/common/WlanChannel.asp?&1=1';
export const MAX_RULES = 8;

const DIFF = 'إعداد الواي فاي في راوترك مختلف عن اللي نعرفه — ما أرسلنا شي';
const flag = (html: string, n: string) => html.match(new RegExp(`var\\s+${n}\\s*=\\s*['"]?(\\w+)['"]?`))?.[1];
const off = (html: string, names: string[]) => names.every(n => flag(html, n) === '0');

export const basicOk = (html: string) => /function\s+AddParaForCover/.test(html) && !/WLANConfigAction/.test(html)
  && flag(html, 'HiLinkRoll') === '1' && flag(html, 'HilinkStart') === '1'
  && off(html, ['OIFlag', 't2Flag', 'DslTalkTalkFlag', 'WPS20AuthSupported', 'staIsolationFlag', 'ForbidAssocFlag']);

/** الاسم و/أو الكلمة — نفس اللي ترسله الصفحة لشبكة WPA بكلمة مرور */
export function qWlanReq(html: string, row: WlanRow, opts: { ssid?: string; password?: string }): X6Req {
  if (!basicOk(html)) throw new Error(DIFF);
  if (opts.ssid !== undefined && !/^[\x20-\x7e]+$/.test(opts.ssid)) throw new Error('راوترك يقبل اسم الشبكة بالإنجليزي والأرقام بس');
  const a = ctorArgs(html, 'stWlan').find(x => x[0] === row.domain);
  const mode = ctorArgs(html, 'stWlanWifi').find(x => x[0] === row.domain)?.[4];
  const psk = ctorArgs(html, 'stPreSharedKey').find(x => x[0] === `${row.domain}.PreSharedKey.1`);
  if (!a || a.length < 24 || !mode || !psk) throw new Error(DIFF);
  const auth: Record<string, string> = { WPA: a[13], '11i': a[15], WPAand11i: a[17] };
  if (auth[row.beacon] !== 'PSKAuthentication' || !row.enc) throw new Error('تشفير هالشبكة مو WPA بكلمة مرور — ما غيّرنا شي');
  const ssid = opts.ssid ?? row.ssid, enc = row.enc, kpp = !!psk[2];
  const masked = flag(html, 'wifiPasswordMask') === '1';
  // الكلمة الحالية: مخفية بنجوم ← الصفحة ما ترسلها؛ ظاهرة ← ترسلها كما هي
  const key = opts.password ?? (masked ? undefined : fixUtf8(kpp ? psk[2] : psk[1] ?? ''));
  if (key !== undefined && !(key.length >= 8 && key.length <= 64)) throw new Error('ما قدرنا نقرأ كلمة الواي فاي الحالية — ما غيّرنا شي');
  const on = row.enabled ? 1 : 0, adv = a[4];
  const pick = (b: string, v: string) => (row.beacon === b ? v : 'EAPAuthentication');
  const f: [string, string | number][] = [
    ['y.Enable', on], ['y.SSIDAdvertisementEnabled', adv], ['y.SSID', ssid], ['y.X_HW_AssociateNum', a[5]], ['y.BeaconType', row.beacon],
    ...(row.beacon === 'WPA' ? [['y.WPAAuthenticationMode', 'PSKAuthentication'], ['y.WPAEncryptionModes', enc]]
      : row.beacon === '11i' ? [['y.IEEE11iAuthenticationMode', 'PSKAuthentication'], ['y.IEEE11iEncryptionModes', enc]]
        : [['y.X_HW_WPAand11iAuthenticationMode', 'PSKAuthentication'], ['y.X_HW_WPAand11iEncryptionModes', enc]]) as [string, string][],
    ...(key !== undefined ? [['k.PreSharedKey', key], ...(kpp ? [['k.KeyPassphrase', key]] : [])] as [string, string][] : []),
    ['y.X_HW_GroupRekey', a[18]],
    ['w.SsidInst', row.inst], ['w.SSID', ssid], ['w.Enable', on], ['w.Standard', mode],
    ['w.BasicAuthenticationMode', 'None'], ['w.BasicEncryptionModes', enc],
    ['w.WPAAuthenticationMode', pick('WPA', 'PSKAuthentication')], ['w.WPAEncryptionModes', enc],
    ['w.IEEE11iAuthenticationMode', pick('11i', 'PSKAuthentication')], ['w.IEEE11iEncryptionModes', enc],
    ['w.MixAuthenticationMode', pick('WPAand11i', 'PSKAuthentication')], ['w.MixEncryptionModes', enc],
    ['w.SSIDAdvertisementEnabled', adv], ['w.WMMEnable', a[6]], ['w.MaxAssociateNum', a[5]], ['w.BeaconType', row.beacon],
    ['w.WEPEncryptionLevel', a[11]], ['w.WEPKeyIndex', a[10]],
    ...(key !== undefined ? [['w.Key', key]] as [string, string][] : []),
  ];
  return {
    path: `/set.cgi?w=InternetGatewayDevice.X_HW_DEBUG.AMP.WifiCoverSetWlanBasic&y=${row.domain}&k=${row.domain}.PreSharedKey.1&RequestFile=html/amp/wlanbasic/WlanBasic.asp`,
    fields: f,
  };
}

/** stWlanWifi في WlanAdvance.asp: [4]=الوضع [5]=القناة [6]=القوة [7]=الدولة [8]=تلقائي [9]=العرض (غير ترتيب x6) */
export function parseAdvanceQ(html: string): AdvRow[] {
  if (!/function\s+stWlanWifi\s*\(\s*domain\s*,\s*Name\s*,\s*Enable\s*,\s*SSID\s*,\s*X_HW_Standard\s*,\s*Channel\s*,\s*TransmitPower\s*,\s*RegulatoryDomain\s*,\s*AutoChannelEnable\s*,\s*X_HW_HT20\s*,\s*PossibleChannels/.test(html)) throw new Error(DIFF);
  return ctorArgs(html, 'stWlanWifi').filter(a => instOf(a[0] ?? '') > 0 && a.length >= 11).map(a => {
    const inst = instOf(a[0]);
    return {
      inst, band: bandOfInst(inst), domain: a[0], ssid: fixUtf8(a[3]), enabled: a[2] === '1', mode: a[4], channel: a[5],
      power: parseInt(a[6], 10) || 100, country: a[7], auto: a[8] === '1', width: a[9], possible: a[10].split(',').map(s => s.trim()).filter(Boolean),
    };
  });
}
export const channelBody = (row: AdvRow, width = row.width) => `freq=${row.band === '5' ? '5G' : '2G'}&country=${row.country}&standard=${row.mode}&width=${width}`;
export const parseChannels = (text: string): string[] => {
  const t = (text ?? '').replace(/^\ufeff/, '').trim();
  return /^\d{1,3}(,\d{1,3})*,?$/.test(t) ? t.split(',').filter(Boolean) : [];
};

/** القناة/العرض/القوة — الصفحة ترسل كل حقولها؛ نغيّر المطلوب ونرجّع الباقي كما قريناه */
export function qAdvReq(html: string, row: AdvRow, ch: AdvChange): X6Req {
  if (!off(html, ['t2Flag', 'AisPrev', 'WdsFlag', 'PTVDFFlag', 'DslTalkTalkFlag', 'cablevisFlag', 'FobidChannel', 'RegulatoryDomainImmutable', 'CountryFixFlag', 'AmpTxBeamformingFlag'])
    || flag(html, 'ProductType') !== '1' || flag(html, 'CfgMode') !== 'STC2' || /WLANConfigAction/.test(html)) throw new Error(DIFF);
  const x = ctorArgs(html, 'stWlanAdv').find(a => a[0] === `${row.domain}.X_HW_AdvanceConf`);
  const g = ctorArgs(html, 'stXHWGlobalConfig').find(a => /X_HW_GlobalConfig$/.test(a[0] ?? ''));
  if (!x || x.length < 5 || !g) throw new Error(DIFF);
  const auto = ch.auto ? true : ch.channel !== undefined ? false : row.auto;
  const five = row.band === '5';
  const f: [string, string | number][] = [
    ['y.Channel', auto ? 0 : ch.channel ?? row.channel], ['y.AutoChannelEnable', auto ? 1 : 0],
    ['y.X_HW_HT20', ch.width ?? row.width], ['y.RegulatoryDomain', row.country], ['y.TransmitPower', ch.power ?? row.power], ['y.X_HW_Standard', row.mode],
    ['x.DtimPeriod', x[1]], ['x.BeaconPeriod', x[2]], ['x.RTSThreshold', x[3]], ['x.FragThreshold', x[4]],
    ...(five ? [['z.BandSteeringPolicy', g[1]]] as [string, string][] : []),
  ];
  return {
    path: `/set.cgi?${five ? `z=${g[0]}&` : ''}x=${row.domain}.X_HW_AdvanceConf&y=${row.domain}&r=InternetGatewayDevice.LANDevice.1.WiFi.Radio.${five ? 2 : 1}&RequestFile=html/amp/wlanadv/WlanAdvance.asp`,
    fields: f,
  };
}
