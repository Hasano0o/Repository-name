/**
 * DNS في ZTE MU5001 — داخل ملف الـ APN. من كود صفحة الراوتر نفسها (archive/router-ZTE-MU5001-add-error-1203-1838.zip):
 *   js/service.js: القراءة APN_configN / ipv6_APN_configN («($)» بين الخانات) · الكتابة goformId=APN_PROC_EX
 *     (save · set_default · delete) وحقول dns_mode / prefer_dns_manual / standby_dns_manual.
 *   js/network/apn_setting.js: index = ترتيب الملف في القائمة · تغيير الملف الافتراضي والنت مقطوع بس.
 * ⚠️ config.js حق MU5001 فيه SHOW_APN_DNS=false: الصفحة تخفي خانات DNS وترسل auto — فالراوتر ممكن ما يحفظها،
 *   عشان كذا: نقرأ بعد الحفظ قبل أي قطع، والميزة على جوال المطوّر بس (utils/devLab) لين تتأكد.
 * صافي بدون شبكة — tests/zteApnDns.test.ts.
 */
export const APN_FIELDS = [
  'apn_interface_version',
  ...Array.from({ length: 20 }, (_, i) => `APN_config${i}`),
  ...Array.from({ length: 20 }, (_, i) => `ipv6_APN_config${i}`),
  'm_profile_name', 'profile_name', 'profile_name_ui', 'apn_mode', 'apn_auto_config', 'ppp_status',
];
/** الملف اللي ننشئه لو الراوتر على APN تلقائي */
export const DNS_PROFILE = 'Bandly DNS';
export const MAX_APN = 10;

export interface ZteApn { name: string; apn: string; auth: string; user: string; pass: string; pdp: string; dnsMode: string; dns1: string; dns2: string }
export interface ZteApnState { mode: 'auto' | 'manual'; list: ZteApn[]; v6: ZteApn[]; auto: ZteApn[]; current: string }

export function parseApn(row?: string): ZteApn | null {
  const f = String(row ?? '').split('($)');
  if (f.length < 8 || !f[0]) return null;
  return {
    name: f[0], apn: f[1] ?? '', auth: (f[4] || 'none').toLowerCase(), user: f[5] ?? '', pass: f[6] ?? '', pdp: f[7] ?? '',
    dnsMode: f[10] ?? '', dns1: f[11] ?? '', dns2: f[12] ?? '',
  };
}
const rows = (xs: (string | undefined)[]) => xs.map(parseApn).filter((x): x is ZteApn => !!x);

export function readApnState(r: Record<string, string>): ZteApnState {
  const n = Array.from({ length: 20 }, (_, i) => i);
  return {
    mode: r.apn_mode === 'manual' ? 'manual' : 'auto',
    list: rows(n.map(i => r[`APN_config${i}`])),
    v6: rows(n.map(i => r[`ipv6_APN_config${i}`])),
    auto: rows((r.apn_auto_config ?? '').split('||')),
    current: Number(r.apn_interface_version) >= 2 ? r.profile_name_ui ?? '' : r.m_profile_name || r.profile_name || '',
  };
}

export const dnsOf = (a?: ZteApn | null) =>
  a && a.dnsMode === 'manual' && a.dns1 ? { manual: true, primary: a.dns1, secondary: a.dns2 || undefined } : { manual: false };

/** حفظ ملف (نفس حقول addOrEditApn في الصفحة) — DNS حق IPv6 يبقى تلقائي مثل ما ترسله صفحة MU5001 */
export function saveBody(a: ZteApn, index: number, dns: { manual: boolean; primary?: string; secondary?: string }, v6?: ZteApn): Record<string, string> {
  const b: Record<string, string> = {
    goformId: 'APN_PROC_EX', apn_action: 'save', apn_mode: 'manual', profile_name: a.name, wan_dial: '*99#', apn_select: 'manual',
    pdp_type: a.pdp, pdp_select: 'auto', pdp_addr: '', index: String(index),
    wan_apn: a.apn, ppp_auth_mode: a.auth, ppp_username: a.user, ppp_passwd: a.pass,
    dns_mode: dns.manual ? 'manual' : 'auto', prefer_dns_manual: dns.manual ? dns.primary ?? '' : '', standby_dns_manual: dns.manual ? dns.secondary ?? '' : '',
  };
  if (a.pdp !== 'IP') {
    const s = v6 ?? a;
    Object.assign(b, {
      ipv6_wan_apn: s.apn, ipv6_ppp_auth_mode: s.auth, ipv6_ppp_username: s.user, ipv6_ppp_passwd: s.pass,
      ipv6_dns_mode: 'auto', ipv6_prefer_dns_manual: '', ipv6_standby_dns_manual: '',
    });
  }
  return b;
}
export const defaultBody = (mode: 'auto' | 'manual', index = 0, pdp = ''): Record<string, string> => ({
  goformId: 'APN_PROC_EX', apn_mode: mode,
  ...(mode === 'manual' ? { apn_action: 'set_default', set_default_flag: '1', pdp_type: pdp, index: String(index) } : {}),
});
export const deleteBody = (index: number): Record<string, string> => ({ goformId: 'APN_PROC_EX', apn_action: 'delete', apn_mode: 'manual', index: String(index) });
