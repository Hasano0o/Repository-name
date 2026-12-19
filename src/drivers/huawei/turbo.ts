/**
 * هواوي «تسريع التطبيقات» (appacceleration) — من كود صفحة العضو (page-appacceleration ١٩ ديسمبر + main.js في H155-383):
 *   GET  /api/appturbo/control  {data:{AppTurboEnable, Scenarios, ScenariosList:"0,1,2", DevicesList:[{MacAddr}], MaxDeviceNum, SaPrivacyNotice}}
 *   POST /api/appturbo/control  {data:{AppTurboEnable:1|0}} · {data:{Scenarios:0}} · {data:{DevicesList:[{MacAddr}]}} (فاضية = كل الأجهزة)
 *   GET  /api/system/HostInfo   [{MACAddress, HostName, ActualName, Active, IsSlave}]
 * 0 ألعاب · 1 فيديو · 2 مكالمات. ما فيها أولوية لآيبي سيرفر — الراوتر يعرف الألعاب بنفسه. راوتر بدونها ← ما تطلع. لسا ما انجرّبت ميداني.
 */
import type { LabItem } from '../types';
import type { HwLabIo } from './labs';

const CTRL = 'appturbo/control';
const SCENE: Record<string, string> = { '0': 'ألعاب', '1': 'فيديو', '2': 'مكالمات' };
interface Turbo { on: boolean; scene: string; scenes: string[]; devs: string[]; notice: boolean }
const up = (m: unknown) => String(m ?? '').trim().toUpperCase();

export function parseTurbo(text: string): Turbo | null {
  let d: any;
  try { d = JSON.parse(text)?.data; } catch { return null; }
  if (!d || typeof d !== 'object' || d.AppTurboEnable === undefined) return null;
  return {
    on: parseInt(String(Number(d.AppTurboEnable)), 10) === 1, scene: String(d.Scenarios ?? ''),
    scenes: String(d.ScenariosList ?? '').split(',').map(x => x.trim()).filter(x => SCENE[x]),
    devs: Array.isArray(d.DevicesList) ? d.DevicesList.map((x: any) => up(x?.MacAddr)).filter(Boolean) : [],
    notice: Number(d.SaPrivacyNotice) === 1,
  };
}
export function parseHosts(text: string): { mac: string; name: string }[] {
  try {
    const l = JSON.parse(text);
    if (!Array.isArray(l)) return [];
    return l.filter(h => h?.MACAddress && h.IsSlave !== true && (h.Active === true || h.Active46 === true || h.V6Active === true))
      .map(h => ({ mac: String(h.MACAddress), name: String(h.ActualName || h.HostName || h.MACAddress).slice(0, 24) }));
  } catch { return []; }
}

export async function turboLabs(io: HwLabIo): Promise<LabItem[]> {
  const t = parseTurbo(await io.get(CTRL).catch(() => ''));
  if (!t) return [];
  const out: LabItem[] = [{
    id: 'hw-turbo', group: 'الألعاب', kind: 'toggle', cmd: CTRL, title: 'تسريع التطبيقات والألعاب', value: t.on ? '1' : '0',
    desc: 'الراوتر يقدّم الألعاب اللي يعرفها على باقي الاستخدام. يفيد وقت الضغط في البيت — بنق البرج والسيرفر ما يتغيّر.',
    confirm: !t.on && t.notice ? 'راوترك يعرض إشعار خصوصية لهالميزة قبل التشغيل. اقراه أول في صفحة الراوتر ← تسريع التطبيقات. لو كمّلت من هنا يعني إنك موافق عليه.' : undefined,
  }];
  if (!t.on) return out;
  if (t.scenes.length > 1) {
    out.push({ id: 'hw-turbo-scene', group: 'الألعاب', kind: 'choice', cmd: CTRL, title: 'وش نسرّع؟', value: t.scene, options: t.scenes.map(v => ({ value: v, label: SCENE[v] })) });
  }
  const hosts = parseHosts(await io.get('system/HostInfo').catch(() => ''));
  if (hosts.length) {
    const one = t.devs.length === 1 ? hosts.find(h => up(h.mac) === t.devs[0])?.mac : undefined;
    out.push({
      id: 'hw-turbo-dev', group: 'الألعاب', kind: 'choice', cmd: CTRL, title: 'جهاز اللعب',
      desc: t.devs.length > 1 ? `الحين ${t.devs.length} أجهزة مختارة من صفحة الراوتر — لو اخترت هنا يصير جهاز واحد بس.` : 'اختر السوني أو الجوال اللي تلعب عليه، أو كل الأجهزة.',
      value: t.devs.length ? one : 'all', options: [{ value: 'all', label: 'كل الأجهزة' }, ...hosts.map(h => ({ value: h.mac, label: h.name }))],
    });
  }
  return out;
}

export async function turboRun(io: HwLabIo, id: string, value?: string): Promise<string> {
  let data: Record<string, unknown>;
  let ok: (t: Turbo) => boolean;
  if (id === 'hw-turbo' && (value === '0' || value === '1')) {
    data = { AppTurboEnable: Number(value) }; ok = t => t.on === (value === '1');
  } else if (id === 'hw-turbo-scene' && value && SCENE[value]) {
    data = { Scenarios: Number(value) }; ok = t => t.scene === value;
  } else if (id === 'hw-turbo-dev' && value === 'all') {
    data = { DevicesList: [] }; ok = t => !t.devs.length;
  } else if (id === 'hw-turbo-dev' && /^[0-9a-f]{2}([:-]?[0-9a-f]{2}){5}$/i.test(value ?? '')) {
    data = { DevicesList: [{ MacAddr: value }] }; ok = t => t.devs.length === 1 && t.devs[0] === up(value);
  } else throw new Error('اختيار غير معروف');
  const r = await io.postJson(CTRL, { data });
  const code = /"code"\s*:\s*"?(\d{5,6})|<code>(\d+)/.exec(r);
  if (code) throw new Error(`${CTRL}: الراوتر رفض (${code[1] ?? code[2]})`);
  await new Promise(res => setTimeout(res, 1500));
  const t = parseTurbo(await io.get(CTRL));
  if (!t || !ok(t)) throw new Error(`${CTRL}: الراوتر قبل الأمر بس القراءة بعده ما تغيّرت`);
  return 'تم';
}
