/**
 * زيكسل NR5103E / NR5103EV2 — «مزايا تجريبية» (٢٩ نوفمبر — طلب حسن «ابنها كامله»).
 * كل أمر هنا موجود في app.js للموديلين (ملفات FULL على الرسيفر — التقرير claude/bandly-zyxel-missing.md):
 *   cellwan_plmn + cellwan_wait_state  اختيار الشبكة والبحث (INTF_Available_Networks "حالة_اسم_نوع_PLMN,…" · INTF_Network_Requested "" = تلقائي)
 *   cellwan_sim                         حالة الشريحة و PIN (USIM_Status · USIM_PIN_Protection · USIM_PIN_RemainingAttempts)
 *   cellular                            حد الاستهلاك (Bdg_*) + تصفير العداد {ResetNow:true}
 *   cellwan_psru                        IP Passthrough (Passthru_Enable · Passthru_Mode · Passthru_MacAddr)
 *   wifi_others                         قوة الإرسال wlTxPwrPcnt (Index 1 = 2.4 · 5 = 5G) — الصفحة ترسل كل الحقول
 *   qos                                 Enable · UpRate · DownRate
 *   lanadv                              UPnP · NATTEnable (NAT-T يحتاج UPnP شغّال)
 *   nat_conf                            ALG (NAT_ALG/SIP_ALG/RTSP_ALG/PPTP_ALG/IPSEC_ALG ← الصفحة ترسل Nat/Sip/Rtsp/Pptp/Ipsec)
 *   wifi_easy_mesh                      EasyMeshEnable · Controller_mode · BH_band
 *   paren_ctl                           الرقابة الأبوية: [0] = PrentalCtlEnable، الباقي ملفات {Index, pcpEnable}
 *   nat · static_dhcp · wlan_scheduler  قراءة (فتح المنافذ/الحجز/جدولة الواي فاي)
 * لسا ما انجرّبت على راوتر حقيقي — أي رفض يطلع للعضو باسم الأمر ويوصلنا بتقرير الخطأ.
 */
import type { LabItem } from '../types';

export interface ZxLabIo {
  /** GET /cgi-bin/DAL?oid= ← Object[] */
  list(oid: string, query?: Record<string, string | number>): Promise<any[]>;
  put(oid: string, body: unknown): Promise<void>;
  /** بعد أي تغيير في الواي فاي (Wireless?action=WlCheck) */
  wlCheck(): Promise<void>;
}

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const yes = (v: unknown) => v === true || v === 1 || /^(1|true|enable|enabled|on)$/i.test(s(v));

export interface ZxPlmn { raw: string; status: string; name: string; type: string; plmn: string }
/** "1_STC_LTE_42001,3_Zain_LTE_42004" ← نفس networkScanTableContent في الصفحة */
export function parsePlmns(v: unknown): ZxPlmn[] {
  return s(v).split(',').map(x => x.trim()).filter(Boolean).map(raw => {
    const [status = '', name = '', type = '', plmn = ''] = raw.split('_');
    return { raw, status, name, type, plmn };
  });
}
const PLMN_STATUS: Record<string, string> = { '0': 'غير معروفة', '1': 'متاحة', '2': 'الحالية', '3': 'ممنوعة' };
export const plmnStatus = (st: string) => PLMN_STATUS[st] ?? (/curr/i.test(st) ? 'الحالية' : /forb/i.test(st) ? 'ممنوعة' : /avail/i.test(st) ? 'متاحة' : st);

const SIM_STATUS: Record<string, string> = {
  DEVST_SIM_RDY: 'جاهزة ✓', DEVST_NO_SIM: 'ما فيه شريحة', DEVST_SIM_PIN: 'مقفلة برمز PIN', DEVST_SIM_PUK: 'مقفلة برمز PUK',
  DEVST_SIM_ERR: 'خطأ في الشريحة', DEVST_INVALIDSIM: 'شريحة غير صالحة',
};

/** أول حقل اسمه يطابق — للحقول اللي ما انحفظ اسمها بالضبط في الملفات (اسم الملف/الوصف/المنفذ) */
export function pick(o: any, re: RegExp): string {
  if (!o || typeof o !== 'object') return '';
  const k = Object.keys(o).find(x => re.test(x));
  return k ? s(o[k]) : '';
}

export const TX_POWERS = ['100', '75', '50', '25'];
const ALGS: { key: string; send: string; title: string }[] = [
  { key: 'NAT_ALG', send: 'Nat', title: 'NAT ALG' },
  { key: 'SIP_ALG', send: 'Sip', title: 'SIP ALG (المكالمات)' },
  { key: 'RTSP_ALG', send: 'Rtsp', title: 'RTSP ALG (البث)' },
  { key: 'PPTP_ALG', send: 'Pptp', title: 'PPTP ALG (VPN)' },
  { key: 'IPSEC_ALG', send: 'Ipsec', title: 'IPsec ALG (VPN)' },
];

const safe = async <T>(p: Promise<T>, d: T): Promise<T> => { try { return await p; } catch { return d; } };

export async function zxLabs(io: ZxLabIo): Promise<LabItem[]> {
  const [plmn, sim, cell, psru, w24, w5, qos, lanadv, nat, mesh, pc, fwd, sdhcp, wsch] = await Promise.all([
    safe(io.list('cellwan_plmn'), []), safe(io.list('cellwan_sim'), []), safe(io.list('cellular'), []),
    safe(io.list('cellwan_psru'), []), safe(io.list('wifi_others', { Index: 1 }), []), safe(io.list('wifi_others', { Index: 5 }), []),
    safe(io.list('qos'), []), safe(io.list('lanadv'), []), safe(io.list('nat_conf'), []), safe(io.list('wifi_easy_mesh'), []),
    safe(io.list('paren_ctl'), []), safe(io.list('nat'), []), safe(io.list('static_dhcp'), []), safe(io.list('wlan_scheduler'), []),
  ]);
  const out: LabItem[] = [];

  // ─── الشبكة ───
  const p = plmn[0];
  if (p) {
    const nets = parsePlmns(p.INTF_Available_Networks);
    const req = s(p.INTF_Network_Requested);
    out.push({
      id: 'plmn-list', group: 'الشبكة', kind: 'info', title: 'الشبكات حولك', cmd: 'cellwan_plmn',
      desc: nets.length ? 'آخر بحث سواه الراوتر.' : 'ما فيه نتيجة بحث — اضغط «ابحث عن الشبكات».',
      rows: nets.map(n => ({ label: `${n.name || n.plmn} · ${n.type}`, value: `${plmnStatus(n.status)}${n.plmn ? ` (${n.plmn})` : ''}` })),
    });
    out.push({
      id: 'plmn-scan', group: 'الشبكة', kind: 'action', title: 'ابحث عن الشبكات', cmd: 'cellwan_plmn',
      desc: 'الراوتر يدوّر على كل الشركات اللي توصله (دقيقة إلى ٣ دقايق). ارجع للصفحة بعدها.',
      confirm: 'النت بينقطع أثناء البحث (لين ٣ دقايق). نكمل؟',
    });
    if (nets.length) {
      out.push({
        id: 'plmn', group: 'الشبكة', kind: 'choice', title: 'اختيار الشبكة', cmd: 'cellwan_plmn',
        desc: 'تلقائي = الراوتر يختار. اختيار شركة يثبّته عليها (يفيد في التجوال).',
        value: req && req !== 'SCANNING' ? req : 'auto',
        options: [{ value: 'auto', label: 'تلقائي' }, ...nets.filter(n => n.status !== '3').map(n => ({ value: n.raw, label: `${n.name || n.plmn} ${n.type}` }))],
        confirm: 'النت بينقطع دقيقة لين يتصل على الشبكة الجديدة. نكمل؟',
      });
    }
  }

  // ─── الشريحة ───
  const sm = sim[0];
  if (sm) {
    out.push({
      id: 'sim', group: 'الشريحة', kind: 'info', title: 'حالة الشريحة', cmd: 'cellwan_sim',
      rows: [
        { label: 'الحالة', value: SIM_STATUS[s(sm.USIM_Status)] ?? s(sm.USIM_Status) },
        { label: 'حماية PIN', value: yes(sm.USIM_PIN_Protection) ? 'شغّالة' : 'طافية' },
        ...(sm.USIM_PIN_RemainingAttempts !== undefined ? [{ label: 'محاولات PIN الباقية', value: s(sm.USIM_PIN_RemainingAttempts) }] : []),
        ...(sm.USIM_PUK_RemainingAttempts !== undefined ? [{ label: 'محاولات PUK الباقية', value: s(sm.USIM_PUK_RemainingAttempts) }] : []),
      ],
    });
  }

  // ─── الباقة (حد الاستهلاك في الراوتر) ───
  const c = cell[0];
  if (c && Object.keys(c).some(k => /^Bdg_/.test(k))) {
    const rows = [{ label: 'حد الاستهلاك', value: yes(c.Bdg_Enable) ? 'شغّال' : 'طافي' }];
    if (yes(c.Bdg_ByteEnable)) rows.push({ label: 'حد البيانات', value: `${s(c.Bdg_ByteValue)} (${s(c.Bdg_ByteMode) === 'DownUp' ? 'تنزيل + رفع' : s(c.Bdg_ByteMode)})` });
    if (yes(c.Bdg_TimeEnable)) rows.push({ label: 'حد الوقت', value: s(c.Bdg_TimeValue) });
    rows.push({ label: 'يوم التصفير', value: Number(c.Bdg_ResetDay) > 0 ? `يوم ${s(c.Bdg_ResetDay)} كل شهر` : 'آخر يوم بالشهر' });
    if (yes(c.Bdg_DropWWAN)) rows.push({ label: 'لما يخلص', value: 'يقطع النت' });
    out.push({ id: 'budget', group: 'الباقة', kind: 'info', title: 'حد الاستهلاك في الراوتر', cmd: 'cellular', rows });
    out.push({ id: 'budget-reset', group: 'الباقة', kind: 'action', title: 'صفّر عدّاد الاستهلاك', cmd: 'cellular', confirm: 'نصفّر عدّاد الراوتر من الحين؟' });
  }

  // ─── الألعاب ───
  const la = lanadv[0];
  if (la && la.NATTEnable !== undefined) {
    out.push({ id: 'natt', group: 'الألعاب', kind: 'toggle', title: 'NAT-T', desc: 'يمشي مع UPnP — لازم UPnP يكون شغّال.', value: yes(la.NATTEnable) ? '1' : '0', cmd: 'lanadv' });
  }
  const q = qos[0];
  if (q && q.Enable !== undefined) {
    out.push({
      id: 'qos', group: 'الألعاب', kind: 'toggle', title: 'QoS (تنظيم الأولوية)', cmd: 'qos',
      desc: `الرفع ${s(q.UpRate) || '—'} · التنزيل ${s(q.DownRate) || '—'} كيلوبت`, value: yes(q.Enable) ? '1' : '0',
    });
  }
  const nc = nat[0];
  if (nc) for (const a of ALGS) {
    if (nc[a.key] === undefined) continue;
    out.push({ id: `alg:${a.key}`, group: 'الألعاب', kind: 'toggle', title: a.title, value: yes(nc[a.key]) ? '1' : '0', cmd: 'nat_conf' });
  }
  if (fwd.length) {
    out.push({
      id: 'portfwd', group: 'الألعاب', kind: 'info', title: `المنافذ المفتوحة (${fwd.length})`, cmd: 'nat',
      rows: fwd.slice(0, 20).map(r => ({
        label: pick(r, /^Description$|desc/i) || pick(r, /name/i) || `قاعدة ${s(r.Index)}`,
        value: `${pick(r, /ExternalPort(Start)?$/i) || pick(r, /externalport/i)} ← ${pick(r, /InternalClient|InternalIP|LocalIP/i)} ${pick(r, /Protocol/i)}`.trim(),
      })),
    });
  }
  if (sdhcp.length) {
    out.push({
      id: 'sdhcp', group: 'الألعاب', kind: 'info', title: `آي بي ثابت للأجهزة (${sdhcp.length})`, cmd: 'static_dhcp',
      rows: sdhcp.slice(0, 20).map(r => ({ label: s(r.MACAddr), value: `${s(r.IPAddr)}${yes(r.Enable) ? '' : ' (طافي)'}` })),
    });
  }

  // ─── الواي فاي ───
  for (const [band, w] of [['2.4', w24[0]], ['5', w5[0]]] as const) {
    if (!w || w.wlTxPwrPcnt === undefined) continue;
    const v = s(w.wlTxPwrPcnt);
    out.push({
      id: `txpwr:${band}`, group: 'الواي فاي', kind: 'choice', title: `قوة إرسال ${band === '2.4' ? '2.4' : '5'} GHz`, cmd: 'wifi_others',
      desc: 'أقل = تغطية أصغر وتشويش أقل على الجيران. ١٠٠٪ = أقصى تغطية.',
      value: v, options: [...new Set([...TX_POWERS, v])].map(x => ({ value: x, label: `${x}٪` })),
      confirm: 'الأجهزة بتنقطع عن الواي فاي ثواني وترجع. نكمل؟',
    });
  }
  const me = mesh[0];
  if (me && me.EasyMeshEnable !== undefined) {
    out.push({ id: 'mesh', group: 'الواي فاي', kind: 'toggle', title: 'EasyMesh (ربط المقوّيات)', value: yes(me.EasyMeshEnable) ? '1' : '0', cmd: 'wifi_easy_mesh', confirm: 'الواي فاي بيعيد تشغيله (دقيقة). نكمل؟' });
  }
  if (wsch.length) {
    out.push({
      id: 'wsched', group: 'الواي فاي', kind: 'info', title: `جدولة الواي فاي (${wsch.length})`, cmd: 'wlan_scheduler',
      rows: wsch.slice(0, 12).map(r => {
        const t = (h: unknown, m: unknown) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        return { label: `${pick(r, /^Name$|name/i) || `قاعدة ${s(r.Index)}`}${yes(r.Enable) ? '' : ' (طافية)'}`, value: `${t(r.TimeStartHour, r.TimeStartMin)} – ${t(r.TimeStopHour, r.TimeStopMin)} · ${s(r.Days)}` };
      }),
    });
  }

  // ─── الرقابة الأبوية ───
  if (pc.length > 1) {
    const globalOn = yes(pc[0]?.PrentalCtlEnable);
    for (const r of pc.slice(1, 13)) {
      const idx = s(r.Index);
      if (!idx) continue;
      out.push({
        id: `pc:${idx}`, group: 'الرقابة الأبوية', kind: 'toggle', cmd: 'paren_ctl',
        title: pick(r, /^Name$|ProfileName|pcpName|name/i) || `ملف ${idx}`,
        desc: `${s(r.MACAddressList).split(',').filter(Boolean).length} جهاز${globalOn ? '' : ' · الرقابة طافية من صفحة الراوتر'}`,
        value: yes(r.pcpEnable) ? '1' : '0',
      });
    }
  }

  // ─── الشبكة الداخلية ───
  const ps = psru[0];
  if (ps && ps.Passthru_Enable !== undefined) {
    out.push({
      id: 'psru', group: 'متقدم', kind: 'toggle', title: 'IP Passthrough', cmd: 'cellwan_psru',
      desc: `يعطي جهاز واحد الآي بي الحقيقي (${s(ps.Passthru_Mode) === 'Fixed' ? `ثابت: ${s(ps.Passthru_MacAddr)}` : 'أول جهاز يطلب'}). للمتقدمين بس.`,
      value: yes(ps.Passthru_Enable) ? '1' : '0',
      confirm: 'الراوتر بيقطع النت ويطلعك من صفحته، وممكن يتغيّر آي بي جهازك. متأكد؟',
    });
  }
  return out;
}

export async function zxRunLab(io: ZxLabIo, id: string, value?: string): Promise<string | void> {
  const on = value === '1';
  const first = async (oid: string, query?: Record<string, string | number>) => {
    const o = (await io.list(oid, query))[0];
    if (!o) throw new Error(`${oid}: الراوتر ما رجّع الإعداد`);
    return o;
  };
  if (id === 'plmn-scan' || id === 'plmn') {
    const p = await first('cellwan_plmn');
    const ws = (await io.list('cellwan_wait_state').catch(() => [] as any[]))[0];
    const scan = id === 'plmn-scan';
    const want = scan ? 'SCANNING' : value === 'auto' || !value ? '' : value;
    // نفس الصفحة: لو فيه cellwan_wait_state نكتب الحالة فيه، وإلا «SCANNING» يروح في الطلب نفسه
    if (ws) await io.put('cellwan_wait_state', { ...ws, WAIT_STATE_PLMN: scan ? 'SCANNING' : 'SETTING' });
    await io.put('cellwan_plmn', { ...p, INTF_Network_Requested: ws && scan ? '' : want });
    return scan ? 'بدأ البحث — ارجع لهالصفحة بعد ٢–٣ دقايق تلقى الشبكات.' : 'انحفظ — الراوتر يتصل على الشبكة الحين (دقيقة).';
  }
  if (id === 'budget-reset') { await io.put('cellular', { ResetNow: true }); return 'تصفّر العدّاد ✓'; }
  if (id === 'natt') {
    const la = await first('lanadv');
    if (on && !yes(la.UPnPEnable)) throw new Error('شغّل UPnP أول من مركز التحكم');
    await io.put('lanadv', { UPnPEnable: yes(la.UPnPEnable), NATTEnable: on });
    return;
  }
  if (id === 'qos') { const q = await first('qos'); await io.put('qos', { ...q, Enable: on }); return; }
  if (id.startsWith('alg:')) {
    const key = id.slice(4);
    const a = ALGS.find(x => x.key === key);
    if (!a) throw new Error('ميزة غير معروفة');
    const nc = await first('nat_conf');
    const body: Record<string, unknown> = { ...nc, [key]: on };
    for (const x of ALGS) body[x.send] = x.key === key ? on : yes(nc[x.key]);
    await io.put('nat_conf', body);
    return;
  }
  if (id.startsWith('txpwr:')) {
    const idx = id.endsWith(':5') ? 5 : 1;
    const v = Number(value);
    if (!Number.isFinite(v) || v < 1 || v > 100) throw new Error('قيمة غير صالحة');
    const w = await first('wifi_others', { Index: idx });
    await io.put('wifi_others', { ...w, wlTxPwrPcnt: v, Index: idx });
    await io.wlCheck();
    return;
  }
  if (id === 'mesh') {
    const me = await first('wifi_easy_mesh');
    await io.put('wifi_easy_mesh', { EasyMeshEnable: on, Controller_mode: me.Controller_mode, BH_band: me.BH_band });
    await io.wlCheck();
    return;
  }
  if (id.startsWith('pc:')) { await io.put('paren_ctl', { Index: Number(id.slice(3)), pcpEnable: on }); return; }
  if (id === 'psru') {
    const ps = await first('cellwan_psru');
    await io.put('cellwan_psru', { ...ps, Passthru_Enable: on });
    return 'انحفظ — الراوتر بيعيد الاتصال، ادخل التطبيق من جديد بعد دقيقة.';
  }
  throw new Error('راوترك ما فيه هالميزة');
}
