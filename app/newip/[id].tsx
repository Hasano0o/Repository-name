import { runRouterOp } from '../../src/utils/routerOp';
import { useLeaveGuard } from '../../src/ui/useLeaveGuard';
/**
 * آي بي جديد — تصعيد تلقائي: ١) قطع بيانات سريع  ٢) لو نفس الآي بي: فصل كامل عن البرج (reattach)
 * — هذا اللي يخلي الشركة تفك الآي بي مثل الطفي — ٣) إعادة تشغيل كخيار أخير.
 * التصميم: صورة حسن ٢٩ ديسمبر ٢٠٢٦ (ليلي ونهاري) — PageKit + ControlArt.
 * نعرض الآي بي العام (اللي تشوفه المواقع والألعاب) وآي بي الراوتر الداخلي عند الشركة، قبل وبعد.
 */
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, useWindowDimensions } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { reportError } from '../../src/services/errors';
import { diag } from '../../src/services/diag';
import { withSession, withSessionPatient } from '../../src/store/sessions';
import { waitOnline, freeRelease, readSnapOrStop } from '../../src/utils/safeLock';
import { savePending, clearPending } from '../../src/store/pendingRestore';
import { isDark } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { Icon } from '../../src/ui/Icon';
import { NeonCard } from '../../src/ui/HomeArt';
import { FootWaves, HeroCard, IpPin, IpShield, RiseBars, SecTitle, TargetArt } from '../../src/ui/ControlArt';
import { Chip, Chips, Glow, Head, K, MainBtn, PG, SoftBtn, WarnBar, WavePage } from '../../src/ui/PageKit';
import { measureUrl, regionUrls, selectedRegion, GameRegion } from '../../src/utils/latency';
import { HuntTry, HuntGoal, huntTargets, huntStop, huntBest, huntHit, huntFastest, autoTarget } from '../../src/utils/ipHunt';
import { IpGuard, getIpGuard, setIpGuard, clearIpGuard, IP_GUARD_HOURS } from '../../src/store/ipGuard';
import { quickDown } from '../../src/utils/speedLive';
import { runSpeedTest } from '../../src/utils/speedtest';
import { NetSnap, compareRows, compareVerdict, mixedHint, fmtCmp } from '../../src/utils/ipCompare';

import { sheet, LOCALE, tr } from '../../src/i18n';

/** وضع التجربة: ضغطة ٣ ثواني على العنوان — يفعّل الفصل عن البرج على ZTE لهالجهاز بس */
const LAB_KEY = 'bandly.lab.detach';
/** «قِس قبل وبعد» — اختبار سرعة كامل (بنق · بنق وقت التحميل · تحميل · رفع) قبل تغيير الآي بي وبعده */
const MEASURE_KEY = 'bandly.newip.measure';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

interface Ips { pub?: string; wan?: string }
const snapTxt = (n: NetSnap) => `${n.ping ?? '—'}/${n.loaded ?? '—'}ms ${n.down ?? '—'}↓ ${n.up ?? '—'}↑`;

/** الآي بي العام كما تشوفه المواقع — مصدرين، أي واحد يرد يكفي */
async function publicIp(): Promise<string | undefined> {
  const one = async (url: string, parse: (t: string) => string | undefined) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    try {
      const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}b=${Date.now()}`, { signal: ctrl.signal });
      return parse(await r.text());
    } catch {
      return undefined;
    } finally {
      clearTimeout(t);
    }
  };
  const a = await one('https://api.ipify.org?format=json', t => { try { return JSON.parse(t).ip; } catch { return undefined; } });
  if (a) return a;
  return one('https://1.1.1.1/cdn-cgi/trace', t => t.match(/^ip=(.+)$/m)?.[1]?.trim());
}

async function readIps(r: SavedRouter): Promise<Ips> {
  const [pub, wan] = await Promise.all([
    publicIp(),
    withSession(r, async d => (d.getDeviceDetails ? (await d.getDeviceDetails()).wanIp : undefined), false).catch(() => undefined),
  ]);
  return { pub, wan: wan || undefined };
}

export default function NewIp() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [supported, setSupported] = useState(true);
  const [before, setBefore] = useState<Ips | null>(null);
  const [after, setAfter] = useState<Ips | null>(null);
  const [busy, setBusy] = useState(false);
  // خروج وقت الفحص ← تأكيد (كان يكمل بالخلفية ويطلع «الراوتر مشغول» لو رجع)
  useLeaveGuard(busy, { what: 'آي بي جديد' });
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      const r = await getRouter(id);
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try {
        const [can, det, reb] = await withSession(r, async d => [!!d.reconnectData, !!d.reattach, !!d.reboot] as const, false).catch(() => [false, false, false] as const);
        if (!mounted.current) return;
        setSupported(can || det);
        setCanQuick(can);
        // الفصل عن البرج (reattach) موقوف لين نتأكد منه على راوتر حقيقي — على ZTE خلّى الراوتر بدون أبراج
        // الفصل عن البرج: هواوي بس (يحوّل وضع الشبكة لـ 3G ثواني ويرجّعه — نفس مدة ١٠–١٥ ثانية اللي تغيّر الآي بي).
        // ZTE موقوف — خلّى الراوتر بدون أبراج في التجربة
        // وضع التجربة (ضغطة طويلة على العنوان): يفعّل الفصل على ZTE لجهاز المطوّر بس
        let labOn = false;
        try { labOn = (await AsyncStorage.getItem(LAB_KEY)) === '1'; } catch {}
        if (!mounted.current) return;
        setLab(labOn);
        // الراوتر قال قبل إنه ما يقدر ينفصل (لا وضع مؤقت ولا تردد نوقفه عليه) — ما نجرّب كل مرة
        let noDetach = false;
        try { noDetach = (await AsyncStorage.getItem(`newip.nodetach2.${r.id}`)) === '1'; } catch {}
        // FiberHome الجديد: وضع الطيران من صفحة الراوتر نفسها (networkSet.js) — reattach موجود بس في v2
        setCanDetach(!noDetach && det && (/huawei|fiberhome/i.test(r.driverId) || (labOn && /zte/i.test(r.driverId))));
        try { setSkipQuick((await AsyncStorage.getItem(`newip.reboot.${r.id}`)) === '1'); } catch {}
        try { setDetachFirst(labOn || (await AsyncStorage.getItem(`newip.detach.${r.id}`)) === '1'); } catch {}
        setCanReboot(reb && r.driverId !== 'device');
        setBefore(await readIps(r));
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
    return () => { mounted.current = false; };
  }, [id]);

  const [canReboot, setCanReboot] = useState(false);
  const [canQuick, setCanQuick] = useState(false);
  const [canDetach, setCanDetach] = useState(false);
  const [lab, setLab] = useState(false);
  /** مدة الفصل والرجوع بالثواني (تظهر في وضع التجربة) */
  const [detachSecs, setDetachSecs] = useState<number | null>(null);
  const toggleLab = async () => {
    const next = !lab;
    try { await AsyncStorage.setItem(LAB_KEY, next ? '1' : '0'); } catch {}
    setLab(next);
    Alert.alert('وضع التجربة', next
      ? 'تفعّل: الفصل عن البرج شغّال على ZTE في هالجهاز بس. اطلع من الشاشة وارجع لها.'
      : 'انطفى وضع التجربة. اطلع من الشاشة وارجع لها.');
  };
  /** القطع السريع ما نفع مع هالراوتر قبل؟ نروح لإعادة التشغيل على طول (أسرع دقيقة) */
  const [skipQuick, setSkipQuick] = useState(false);
  /** الفصل عن البرج نجح قبل مع هالراوتر؟ نبدأ فيه على طول (القطع السريع ما ينفع عند شركته) */
  const [detachFirst, setDetachFirst] = useState(false);
  const [measure, setMeasure] = useState(false);
  useEffect(() => { AsyncStorage.getItem(MEASURE_KEY).then(v => mounted.current && setMeasure(v === '1')).catch(() => {}); }, []);
  const [snapB, setSnapB] = useState<NetSnap | null>(null);
  const [snapA, setSnapA] = useState<NetSnap | null>(null);
  /** اختبار سرعة كامل — فشله ما يوقف تغيير الآي بي (نعرض «—» بداله) */
  const snap = async (when: string): Promise<NetSnap> => {
    try {
      const r = await runSpeedTest(p => {
        if (!mounted.current) return;
        const ph = p.phase === 'download' ? 'التحميل' : p.phase === 'upload' ? 'الرفع' : 'البنق';
        setStatus(`نقيس ${when} — ${ph}${p.mbps ? ` ${fmtCmp(p.mbps, 'Mbps')} Mbps` : ''}...`);
      }, () => !mounted.current);
      return { ping: r.pingMs, loaded: r.loadedPingMs, down: r.downloadMbps, up: r.uploadMbps, mb: r.usedMB };
    } catch (e: any) {
      diag(`[newip] قياس ${when} فشل: ${String(e?.message ?? e).slice(0, 80)}`);
      return {};
    }
  };
  const [mode, setMode] = useState<'normal' | 'reboot'>('normal');

  const [step, setStep] = useState<'' | 'quick' | 'detach' | 'reboot'>('');

  /** هل تغيّر شي عن القديم؟ (العام أو آي بي الراوتر عند الشركة) */
  const differs = (o: Ips, n: Ips) =>
    (!!o.pub && !!n.pub && o.pub !== n.pub) || (!!o.wan && !!n.wan && o.wan !== n.wan);

  /** ننتظر الراوتر يرجع ونقرأ الآي بي — كم محاولة لأن أول ثواني ممكن ما فيه نت */
  const settle = async (ms: number): Promise<Ips> => {
    setStatus('ننتظر الراوتر يتصل...');
    const ok = await waitOnline(info!, ms, () => !mounted.current);
    if (!ok) throw new Error('الراوتر ما رجع يتصل — انتظر دقيقة أو أعد تشغيله');
    setStatus('نقرأ الآي بي الجديد...');
    let fresh: Ips = {};
    for (let i = 0; i < 4 && mounted.current; i++) {
      await sleep(2500);
      fresh = await readIps(info!);
      if (fresh.pub) break;
    }
    return fresh;
  };

  const run = (m: 'auto' | 'reboot' = 'auto') => {
    if (!info) return;
    const direct = m === 'reboot' || (skipQuick && canReboot && !detachFirst);
    const msg = direct
      ? 'نعيد تشغيل الراوتر من التطبيق — هذي الطريقة اللي تغيّر الآي بي عند شركتك. النت بينقطع حوالي دقيقتين، ونعرض لك الآي بي الجديد لما يرجع.'
      : 'نجرّب أول قطع سريع للبيانات (ثواني). لو الشركة رجّعت نفس الآي بي، نعيد تشغيل الراوتر من التطبيق تلقائي (دقيقتين تقريباً).';
    setMode(direct ? 'reboot' : 'normal');
    const doMeasure = measure;
    Alert.alert('آي بي جديد', msg + (doMeasure ? '\n\n📊 ونقيس السرعة قبل وبعد (دقيقة تقريباً لكل قياس، ويستهلك من باقتك حسب سرعة خطك).' : ''), [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'يلا', onPress: async () => {
          // كل خطوات تغيير الآي بي (قطع/فصل/إعادة تشغيل/فك) عملية وحدة على الراوتر
          await runRouterOp(info, 'آي بي جديد', async op => {
          setBusy(true); setError(''); setAfter(null); setStep(''); setSnapB(null); setSnapA(null);
          // آي بي جديد يدوي ← الحماية حق الآي بي القديم ما لها معنى
          clearIpGuard(info.id).catch(() => {}); setGuard(null);
          try {
            const old = before ?? await readIps(info);
            if (mounted.current) setBefore(old);
            let snapBefore: NetSnap = {};
            if (doMeasure) {
              snapBefore = await snap('قبل');
              if (!mounted.current) return;
              setSnapB(snapBefore);
            }
            let fresh: Ips = {};

            const doReboot = async (label: string) => {
              setStep('reboot');
              setStatus(label);
              await withSession(info, d => d.reboot!(), false);
              await sleep(30000);
              return settle(150000).catch(async e3 => {
                // رجع من إعادة التشغيل بدون أبراج: غالباً وضع شبكة/ترددات عالقة — نفكها
                setStatus('الراوتر ما رجع يمسك برج — نفك التثبيتات ونرجّع وضع الشبكة...');
                if (!(await freeRelease(info, t => mounted.current && setStatus(t), undefined, op).catch(() => false))) throw e3;
                return readIps(info);
              });
            };
            if (direct) {
              setStep('reboot');
              fresh = await doReboot('نعيد تشغيل الراوتر...');
            } else {
              // ١) قطع سريع للبيانات
              if (canQuick && !(detachFirst && canDetach)) {
                setStep('quick');
                setStatus(canDetach ? '١/٣ — نقطع البيانات ونرجّعها...' : '١/٢ — نقطع البيانات ونرجّعها...');
                try {
                  await withSession(info, d => d.reconnectData!({ holdSecs: 10 }), false);
                  await sleep(3000);
                  fresh = await settle(60000);
                } catch (e: any) {
                  // الراوتر ما يسمح بقطع الاتصال اليدوي (ZTE MC801A العادي — ما انقطع شي) ← نكمّل لإعادة التشغيل ونتذكره
                  if (!e?.quickUnsupported || !canReboot) throw e;
                  diag(`[newip] quick unsupported → reboot: ${String(e?.message ?? e).slice(0, 80)}`);
                  AsyncStorage.setItem(`newip.reboot.${info.id}`, '1').catch(() => {});
                  setSkipQuick(true);
                }
              }
              // ٢) الشركة رجّعت نفس الآي بي → إعادة تشغيل من التطبيق (الطريقة المؤكدة عند أغلب الشركات)
              if (mounted.current && canReboot && !canDetach && !differs(old, fresh)) {
                setMode('reboot');
                fresh = await doReboot('٢/٢ — الشركة رجّعت نفس الآي بي، نعيد تشغيل الراوتر (دقيقتين تقريباً)...');
                // نتذكّر: المرة الجاية نروح لإعادة التشغيل على طول
                if (differs(old, fresh)) { AsyncStorage.setItem(`newip.reboot.${info.id}`, '1').catch(() => {}); setSkipQuick(true); }
              }
              // (موقوف) فصل كامل عن البرج
              if (mounted.current && canDetach && !differs(old, fresh)) {
                setStep('detach');
                setStatus(detachFirst
                  ? 'نفصل الراوتر عن البرج ثواني ونرجّعه (الطريقة اللي تنفع مع شركتك)...'
                  : '٢/٣ — الشركة رجّعت نفس الآي بي، نفصل الراوتر عن البرج ثواني ونرجّعه...');
                const t0 = Date.now();
                setDetachSecs(null);
                try {
                  diag(`newip detach start driver=${info.driverId} lab=${lab ? 1 : 0}`);
                  await detach(info);
                  await sleep(5000);
                  fresh = await settle(90000).catch(async e3 => {
                    // ما رجع يمسك برج: نطلّعه من الوضع المؤقت ونفك التثبيتات — ما نخليه بلا نت
                    setStatus('الراوتر ما رجع يمسك برج — نرجّعه...');
                    await withSessionPatient(info, d => (d.wakeRadio ? d.wakeRadio() : Promise.resolve()), 60_000).catch(() => {});
                    if (await waitOnline(info, 60000, () => !mounted.current)) return readIps(info);
                    if (!(await freeRelease(info, t => mounted.current && setStatus(t), undefined, op).catch(() => false))) throw e3;
                    return readIps(info);
                  });
                  const secs = Math.round((Date.now() - t0) / 1000);
                  setDetachSecs(secs);
                  diag(`newip detach done secs=${secs} changed=${differs(old, fresh) ? 1 : 0}`);
                  if (lab) reportError('newip-lab', new Error(`detach ${info.driverId} ${secs}s changed=${differs(old, fresh) ? 1 : 0}`), info);
                  if (differs(old, fresh)) {
                    AsyncStorage.setItem(`newip.detach.${info.id}`, '1').catch(() => {});
                    setDetachFirst(true);
                  }
                } catch (e2: any) {
                  // الفصل ما زبط على هالموديل — نعرض نتيجة القطع السريع وزر إعادة التشغيل بدل خطأ بس
                  // «ما يسمح بالفصل» = الموديل ما فيه وضع مؤقت (تقرير ٢٥ أكتوبر، هواوي 4G/5G) — مو عطل:
                  // ما نرسله تقرير، ونتذكره عشان المرة الجاية نروح لإعادة التشغيل على طول
                  if (/ما يسمح بالفصل/.test(String(e2?.message ?? e2))) {
                    AsyncStorage.setItem(`newip.nodetach2.${info.id}`, '1').catch(() => {});
                    setCanDetach(false);
                  } else reportError('newip-detach', e2, info);
                  setStep('quick');
                  if (!canQuick) throw e2;
                  fresh = await readIps(info).catch(() => fresh);
                }
                // الفصل ما غيّر الآي بي → إعادة تشغيل (الطريقة المؤكدة)
                if (mounted.current && canReboot && !differs(old, fresh)) {
                  setMode('reboot');
                  fresh = await doReboot('الشركة رجّعت نفس الآي بي — نعيد تشغيل الراوتر (دقيقتين تقريباً)...');
                  // شركتك ما تغيّر الآي بي إلا بإعادة التشغيل ← المرة الجاية نروح لها على طول (نوفر القطع والفصل)
                  if (differs(old, fresh)) {
                    AsyncStorage.setItem(`newip.reboot.${info.id}`, '1').catch(() => {});
                    setSkipQuick(true);
                  }
                }
              }
            }
            if (mounted.current) setAfter(fresh);
            if (doMeasure && mounted.current) {
              // نعطي الاتصال ثواني يستقر بعد ما رجع (أول ثواني بعد الوصل أبطأ من الحقيقة)
              setStatus('ننتظر الاتصال يستقر...');
              await sleep(5000);
              const a = await snap('بعد');
              if (mounted.current) setSnapA(a);
              diag(`[newip] قبل ${snapTxt(snapBefore)} ← بعد ${snapTxt(a)} · تغيّر=${differs(old, fresh) ? 1 : 0}`);
            }
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
            reportError('newip', e, info);
          } finally {
            if (mounted.current) { setBusy(false); setStatus(''); }
          }
          });
        },
      },
    ]);
  };

  /**
   * الفصل عن البرج يحط الراوتر مؤقتاً على وضع بدون خدمة. لو الجوال انفصل وسطه كان يبقى عليه بلا إشارة
   * (newip-detach-1227-152842: «5G فقط» وما رجع). الحين إعداد العضو ينحفظ على الجوال قبله، ونرجّعه هنا —
   * ولو ما قدرنا يرجع لحاله أول ما ينفتح التطبيق على شبكة الراوتر (pendingRecovery).
   */
  const detach = async (r: SavedRouter) => {
    const keep = await readSnapOrStop(r);
    if (keep) await savePending(r.id, keep, 'newip', 'آي بي جديد');
    try {
      await withSession(r, d => d.reattach!(10), false);
      if (keep) await clearPending(r.id);
    } catch (e: any) {
      if (/ما يسمح بالفصل/.test(String(e?.message ?? e))) { if (keep) await clearPending(r.id); throw e; }
      if (mounted.current) setStatus('نرجّع وضع الشبكة...');
      await withSessionPatient(r, d => (d.wakeRadio ? d.wakeRadio() : Promise.resolve()), 60_000).catch(() => {});
      if (keep) await withSessionPatient(r, d => d.restoreLockState!(keep), 90_000).then(() => clearPending(r.id)).catch(() => {});
      throw e;
    }
  };

  // ═══ «دوّر لي على آي بي ممتاز» — يكرر آي بي جديد + قياس بنق لين يوصل الهدف (utils/ipHunt) ═══
  const [region, setRegion] = useState<GameRegion | null>(null);
  const [base, setBase] = useState<number | undefined>();
  /** 'auto' = نوقف أول ما يطلع آي بي أحسن من الحين بوضوح (الافتراضي) */
  const [target, setTarget] = useState<number | 'auto'>('auto');
  const [goalUsed, setGoalUsed] = useState<HuntGoal | null>(null);
  const [guard, setGuard] = useState<IpGuard | null>(null);
  useEffect(() => { if (id) getIpGuard(String(id)).then(g => mounted.current && setGuard(g)).catch(() => {}); }, [id]);
  const [tries, setTries] = useState<HuntTry[]>([]);
  const [huntEnd, setHuntEnd] = useState<'hit' | 'max' | 'stuck' | 'cancel' | null>(null);
  const [hunting, setHunting] = useState(false);
  /** نقيس سرعة التنزيل مع كل محاولة (اختياري — ~٢٥ ميقا لكل محاولة) */
  const [withSpeed, setWithSpeed] = useState(false);
  useEffect(() => { AsyncStorage.getItem('bandly.iphunt.speed').then(v => mounted.current && setWithSpeed(v === '1')).catch(() => {}); }, []);
  const stopHunt = useRef(false);
  useEffect(() => { selectedRegion().then(r => mounted.current && setRegion(r)).catch(() => {}); }, []);
  // الطريقة: الفصل عن البرج لو هو اللي ينفع عندك · القطع السريع · وإلا إعادة التشغيل (دقيقتين لكل محاولة — حد أقل)
  const huntWay: 'detach' | 'quick' | 'reboot' | null =
    detachFirst && canDetach ? 'detach' : canQuick && !skipQuick ? 'quick' : canReboot ? 'reboot' : canDetach ? 'detach' : null;
  // إعادة التشغيل: كل محاولة دقيقتين — العضو يختار (٣ / ٥ / ٨)، الافتراضي ٣
  const [rebootMax, setRebootMax] = useState(3);
  const huntMax = huntWay === 'reboot' ? rebootMax : 8;
  const measureBase = async () => {
    if (!region) return;
    const r0 = await measureUrl(regionUrls(region), 8);
    if (mounted.current && r0.samples) setBase(r0.median);
  };
  useEffect(() => { if (region && !loading && supported) measureBase().catch(() => {}); }, [region, loading, supported]);

  const hunt = () => {
    if (!info || !region || !huntWay) return;
    const auto = target === 'auto';
    if (auto && base === undefined) { Alert.alert('آي بي ممتاز', 'ما قدرنا نقيس بنقك الحالي — تأكد إن جوالك على واي فاي الراوتر، أو اختر رقم.'); return; }
    Alert.alert('آي بي ممتاز',
      (auto
        ? `نغيّر الآي بي ونقيس البنق لـ ${region.name}، ونوقف أول ما يطلع آي بي أحسن من الحين بوضوح (${autoTarget({ auto: true, base: base! })}ms أو أقل${withSpeed ? ' والسرعة ما نزلت' : ''}) — حد أقصى ${huntMax} محاولات.`
        : `نغيّر الآي بي ونقيس البنق لـ ${region.name} لين يصير ${target}ms أو أقل — حد أقصى ${huntMax} محاولات.`) +
      (huntWay === 'reboot' ? '\n\n⚠️ شركتك ما تغيّر الآي بي إلا بإعادة تشغيل — كل محاولة دقيقتين تقريباً والنت ينقطع.' : '\n\nالنت ينقطع ثواني مع كل محاولة.') +
      (withSpeed ? `\n\n📶 ونقيس سرعة التنزيل مع كل محاولة (حتى ٢٥ ميقا لكل وحدة — يعني حتى ${huntMax * 25} ميقا من باقتك).` : '') +
      '\n\nما نقدر نرجع لآي بي قديم — لو ما وصلنا الهدف تبقى على آخر واحد.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'دوّر', onPress: async () => {
            stopHunt.current = false;
            setTries([]); setHuntEnd(null); setError(''); setAfter(null);
            let goal: HuntGoal = auto ? { auto: true, base: base! } : (target as number);
            if (auto && withSpeed) {
              setStatus('نقيس سرعتك الحالية عشان نقارن...');
              const d0 = await quickDown(4000, 25_000_000).catch(() => null);
              if (d0?.mbps) goal = { auto: true, base: base!, baseDown: d0.mbps };
            }
            setGoalUsed(goal);
            await runRouterOp(info, 'آي بي ممتاز', async () => {
              setHunting(true); setBusy(true);
              const list: HuntTry[] = [];
              let prev = (before ?? await readIps(info)).pub;
              try {
                for (let n = 1; n <= huntMax; n++) {
                  if (stopHunt.current || !mounted.current) { setHuntEnd('cancel'); break; }
                  setStatus(`محاولة ${n}/${huntMax} — نغيّر الآي بي...`);
                  if (huntWay === 'reboot') {
                    await withSession(info, d => d.reboot!(), false);
                    await sleep(30000);
                  } else if (huntWay === 'detach') {
                    await detach(info);
                    await sleep(5000);
                  } else {
                    try {
                      await withSession(info, d => d.reconnectData!({ holdSecs: 10 }), false);
                    } catch (e: any) {
                      // الراوتر ما يسمح بالقطع السريع (ZTE MC801A…) ← نتذكر ونرجع لإعادة التشغيل
                      if (e?.quickUnsupported) {
                        AsyncStorage.setItem(`newip.reboot.${info.id}`, '1').catch(() => {});
                        if (mounted.current) setSkipQuick(true);
                        throw new Error('راوترك ما يسمح بالقطع السريع — اختر عدد محاولات إعادة التشغيل (فوق) وجرّب مرة ثانية.');
                      }
                      throw e;
                    }
                    await sleep(3000);
                  }
                  const fresh = await settle(huntWay === 'reboot' ? 150000 : 90000);
                  setStatus(`محاولة ${n}/${huntMax} — نقيس البنق لـ ${region.name}...`);
                  await sleep(1500);
                  const m = await measureUrl(regionUrls(region), 10);
                  let down: number | undefined;
                  if (withSpeed && !stopHunt.current) {
                    setStatus(`محاولة ${n}/${huntMax} — نقيس سرعة التنزيل...`);
                    down = (await quickDown(4000, 25_000_000, () => stopHunt.current).catch(() => null))?.mbps;
                  }
                  const t: HuntTry = {
                    n, ip: fresh.pub, median: m.samples ? m.median : undefined, down,
                    loss: m.samples ? Math.round(m.lossPct) : 100,
                    // ما قرينا الآي بي ← غير معروف (مو «نفسه»)
                    changed: fresh.pub && prev ? fresh.pub !== prev : undefined,
                  };
                  prev = fresh.pub ?? prev;
                  list.push(t);
                  if (mounted.current) { setTries([...list]); setAfter(fresh); }
                  diag(`[iphunt] ${n}/${huntMax} ${huntWay} · ${t.changed === undefined ? 'آي بي ما انقرى' : t.changed ? 'آي بي جديد' : 'نفس الآي بي'} · ${t.median ?? '—'}ms فقد ${t.loss}%${down !== undefined ? ` · ${down}Mbps` : ''}`);
                  const end = huntStop(list, goal, huntMax);
                  if (end) {
                    setHuntEnd(end);
                    // لقينا آي بي ممتاز ← نحميه ٣ ساعات (ما نسوي شي تلقائي يقطع الاتصال)
                    if (end === 'hit') {
                      const g: IpGuard = { until: Date.now() + IP_GUARD_HOURS * 3600_000, ip: t.ip, ms: t.median };
                      await setIpGuard(info.id, g);
                      if (mounted.current) setGuard(g);
                    }
                    break;
                  }
                }
              } catch (e: any) {
                if (mounted.current) setError(e?.message ?? String(e));
                reportError('newip', e, info);
              } finally {
                if (mounted.current) { setHunting(false); setBusy(false); setStatus(''); }
              }
            });
          },
        },
      ]);
  };
  const best = huntBest(tries);
  const fastest = huntFastest(tries);

  const pubChanged = !!before?.pub && !!after?.pub && before.pub !== after.pub;
  const wanChanged = !!before?.wan && !!after?.wan && before.wan !== after.wan;

  /** بطاقة آي بي: القيمة الحين، ولو تغيّر القديم مشطوب فوق والجديد تحته */
  const ipCard = (label: string, icon: ReactNode, changed: boolean, oldV?: string, newV?: string) => {
    const v = (after ? newV : oldV) ?? '—';
    return (
      <View style={[s.ipCard, changed && { borderColor: K.green }]}>
        <View style={s.ipHead}>{icon}<Text style={s.ipLbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text></View>
        {loading ? <ActivityIndicator color={K.violet} style={{ height: 26 }} /> : (
          <>
            {!!after && changed && <Text style={s.ipOld} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{oldV ?? '—'}</Text>}
            <Text style={[s.ip, changed && { color: K.green }, v.length > 16 && { fontSize: 12, lineHeight: 18 }]} numberOfLines={2} selectable>{v}</Text>
          </>
        )}
      </View>
    );
  };
  const pingTone = base === undefined ? K.sub : base <= 80 ? K.green : base <= 150 ? K.gold : K.red;
  const check = (on: boolean, flip: () => void, title: string, sub: string, art?: ReactNode) => (
    <Pressable disabled={busy} onPress={flip} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: busy }} accessibilityLabel={title} style={({ pressed }) => [s.checkRow, busy && { opacity: 0.6 }, pressed && { opacity: 0.7 }]}>
      <View style={[s.check, on && s.checkOn]}>{on && <Icon name="check" size={17} color="#fff" stroke={3} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}><Text style={s.checkT}>{title}</Text><Text style={s.checkS}>{sub}</Text></View>
      {art}
    </Pressable>
  );

  return (
    <WavePage title="آي بي جديد" right={<IpShield />} foot={<FootWaves w={width} />}>
      <HeroCard title={lab ? 'آي بي جديد 🧪' : 'آي بي جديد'} onLongPress={toggleLab} art={<IpPin />}
        sub="نقطع البيانات ثواني، ولو الشركة رجّعت نفس الآي بي نعيد تشغيل الراوتر من التطبيق." />

      <SecTitle icon={<PG n="monitor" size={24} color={K.blue} w={2.1} />} title="معلومات الاتصال الحالية" />
      <View style={s.ips}>
        {ipCard('آي بي الراوتر', <Icon name="router" size={21} color={K.blue} />, wanChanged, before?.wan, after?.wan)}
        {ipCard('الآي بي العام', <Icon name="globe" size={20} color={K.blue} />, pubChanged, before?.pub, after?.pub)}
      </View>

      {!loading && !supported && (
        <WarnBar icon={<Icon name="alert" size={21} color={K.gold} />}>راوترك ما يسمح بقطع البيانات من التطبيق — أعد تشغيله يدوي عشان تاخذ آي بي جديد.</WarnBar>
      )}
      {!loading && supported && (
        <>
          <SecTitle icon={<Icon name="settings" size={23} color={K.blue} />} title="خيارات متقدمة" />
          {check(measure, () => {
            const v = !measure;
            setMeasure(v);
            AsyncStorage.setItem(MEASURE_KEY, v ? '1' : '0').catch(() => {});
          }, 'قياس السرعة قبل وبعد', 'البنق (عادي ووقت التحميل) · التحميل · الرفع', <RiseBars />)}
          <MainBtn text={after ? 'جرّب مرة ثانية' : 'خذ آي بي جديد'} icon={<Icon name="refresh" size={22} color="#fff" stroke={2.4} />} onPress={() => run('auto')} off={busy} busy={busy && !hunting} />
        </>
      )}
      {!!status && !hunting && <Text style={s.statusText} accessibilityLiveRegion="polite">{status}</Text>}
      {!!error && <Text style={s.err}>{error}</Text>}

      {after && !tries.length && (
        <Glow edge={pubChanged || wanChanged ? [K.green, K.green] : [K.gold, K.gold]}>
            {pubChanged ? (
              <>
                <Text style={[s.verdict, { color: K.green }]}>✓ صار عندك آي بي جديد</Text>
                {step === 'detach' && <Text style={s.note}>القطع السريع ما كفى، فصلنا الراوتر عن البرج ورجّعناه — وأخذ آي بي جديد بدون إعادة تشغيل.</Text>}
                {lab && detachSecs !== null && <Text style={s.note}>🧪 الفصل والرجوع أخذ {detachSecs} ثانية</Text>}
              </>
            ) : wanChanged ? (
              <>
                <Text style={[s.verdict, { color: K.green }]}>✓ الراوتر أخذ جلسة جديدة</Text>
                <Text style={s.note}>
                  الآي بي العام بقى نفسه لأن الشركة تشارك الآي بي العام بين مشتركين كثير. هذا طبيعي، وجرّب مرة ثانية بعد دقيقة لو تحتاج آي بي عام مختلف.
                </Text>
              </>
            ) : (
              <>
                <Text style={[s.verdict, { color: K.gold }]}>الشركة رجّعت نفس الآي بي</Text>
                <Text style={s.note}>
                  {mode === 'reboot'
                    ? 'حتى بعد إعادة التشغيل — الشركة مثبّتة نفس الآي بي لشريحتك حالياً. جرّب بعد ساعة.'
                    : step === 'detach'
                      ? 'فصلنا الراوتر عن البرج ورجع بنفس الآي بي — الشركة حاجزته لشريحتك فترة. جرّب إعادة التشغيل، أو انتظر ٥–١٠ دقايق وجرّب.'
                      : 'الشركة تحفظ آي بي الشريحة فترة قصيرة بعد الانقطاع. جرّب إعادة تشغيل الراوتر.'}
                </Text>
                {mode !== 'reboot' && canReboot && (
                  <SoftBtn text="أعد تشغيل الراوتر (أقوى طريقة)" icon={<Icon name="power" size={19} color={K.violet} stroke={2.3} />} flex={false} onPress={() => run('reboot')} off={busy} />
                )}
              </>
            )}
        </Glow>
      )}
        {!!snapB && !!snapA && (() => {
          const rows = compareRows(snapB, snapA);
          const v = compareVerdict(rows);
          const hint = mixedHint(rows);
          const col = (d: string) => d === 'better' ? K.green : d === 'worse' ? K.red : K.text;
          const mb = (snapB.mb ?? 0) + (snapA.mb ?? 0);
          return (
            <Glow>
              <Head icon={<Icon name="chart" size={20} color="#fff" />} title="مقارنة الاتصال" />
              <View style={s.ipBox}>
                <View style={s.cmpRow}>
                  <Text style={[s.cmpLbl, s.cmpHead]}>المؤشر</Text>
                  <Text style={[s.cmpVal, s.cmpHead]}>قبل</Text>
                  <Text style={[s.cmpVal, s.cmpHead]}>بعد</Text>
                </View>
                {rows.map(r => (
                  <View key={r.key} style={s.cmpRow}>
                    <Text style={s.cmpLbl}>{r.label} <Text style={s.cmpUnit}>{r.unit}</Text></Text>
                    <Text style={s.cmpVal}>{fmtCmp(r.before, r.unit)}</Text>
                    <Text style={[s.cmpVal, { color: col(r.dir) }]}>
                      {fmtCmp(r.after, r.unit)}{r.dir === 'better' ? ' ▲' : r.dir === 'worse' ? ' ▼' : ''}
                    </Text>
                  </View>
                ))}
              </View>
              <Text style={[s.verdict, { color: v === 'better' ? K.green : v === 'worse' ? K.gold : K.text }]}>
                {v === 'better' ? '✓ الاتصال الجديد أحسن — خلك عليه'
                  : v === 'worse' ? 'الاتصال الجديد أضعف — جرّب مرة ثانية'
                  : v === 'mixed' ? (hint === 'ping' ? 'البنق تحسّن والسرعة نزلت — زين للألعاب، وللتحميل جرّب مرة ثانية'
                    : hint === 'speed' ? 'السرعة تحسّنت والبنق زاد — زين للتحميل، وللألعاب جرّب مرة ثانية'
                    : 'فيه شي تحسّن وشي نزل')
                  : v === 'same' ? 'ما تغيّر شي واضح'
                  : 'ما قدرنا نقيس — تأكد إن جوالك على واي فاي الراوتر'}
              </Text>
              <Text style={s.note}>
                النتيجة حظ: الآي بي نفسه ما يحدد السرعة، اللي يتغيّر المسار اللي تعطيك إياه الشركة. لو تبي بنق أقل للعبتك، «دوّر لي على آي بي ممتاز» يكرر لك المحاولات لحاله.{mb > 0 ? ` القياسين استهلكوا ${mb} ميقا تقريباً.` : ''}
              </Text>
            </Glow>
          );
        })()}


      {!loading && supported && !!huntWay && !!region && (
        <NeonCard glow="#8a4dff" style={s.hunt} edge={isDark ? ['#5a4cf0', '#8a4dff', '#c04dff'] : ['#d6c9ff', '#c9d8ff', '#d6c9ff']} panel={isDark ? ['#1c1060', '#0a0f3c', '#0a0f3c'] : ['#e4dbff', '#fbfaff', '#ffffff']}>
          <View style={s.huntHead}><TargetArt /><Text style={s.huntT}>دوّر لي على آي بي ممتاز</Text></View>
          <Text style={s.body}>{`نغيّر الآي بي ونقيس البنق لسيرفر لعبتك (${region.name}) لين يطلع الرقم اللي تبيه — بدل ما تجرّب بنفسك مرة ورا مرة.`}</Text>
          <View style={s.pills}>
            <View style={s.pill}><Icon name="pin" size={17} color={K.blue} stroke={2.2} /><Text style={s.pillT}>{`السيرفر: ${tr(region.name)}`}</Text></View>
            <View style={[s.pill, { borderColor: pingTone + '88', backgroundColor: pingTone + '1c' }]}><Icon name="pulse" size={17} color={pingTone} stroke={2.4} /><Text style={[s.pillT, { color: pingTone }]}>{`البنق الحين: ${base !== undefined ? `${base}ms` : '—'}`}</Text></View>
          </View>
          <Text style={s.ask}>البنق اللي تبيه (أو أقل):</Text>
          <Chips>
            <Chip label="✨ تلقائي" on={target === 'auto'} onPress={() => setTarget('auto')} disabled={busy} tone="violet" basis="28%" />
            {huntTargets(base).map(t => <Chip key={t} label={`${t}ms`} on={target === t} onPress={() => setTarget(t)} disabled={busy} tone="violet" basis="28%" />)}
          </Chips>
            {huntWay === 'reboot' && (
              <>
                <Text style={s.ask}>شركتك ما تغيّر الآي بي إلا بإعادة تشغيل — كل محاولة دقيقتين تقريباً. كم محاولة؟</Text>
                <Chips>
                  {[3, 5, 8].map(n => (
                    <Chip key={n} label={`${n} (~${n * 2} د)`} on={rebootMax === n} onPress={() => setRebootMax(n)} disabled={busy} tone="violet" basis="28%" />
                  ))}
                </Chips>
                {canQuick && skipQuick && (
                  <Pressable hitSlop={6} disabled={busy} onPress={() => {
                    AsyncStorage.removeItem(`newip.reboot.${info!.id}`).catch(() => {});
                    setSkipQuick(false);
                  }}>
                    <Text style={s.guardOff}>القطع السريع ما نفع قبل — جرّبه مرة ثانية (ثواني بدل دقيقتين، و٨ محاولات)</Text>
                  </Pressable>
                )}
              </>
            )}
          {check(withSpeed, () => {
            const v = !withSpeed;
            setWithSpeed(v);
            AsyncStorage.setItem('bandly.iphunt.speed', v ? '1' : '0').catch(() => {});
          }, 'قِس سرعة التنزيل كمان', 'حتى ٢٥ ميقا لكل محاولة')}
          {hunting ? (
            <>
              <SoftBtn text="وقّف" icon={<ActivityIndicator color={K.violet} />} flex={false} onPress={() => { stopHunt.current = true; setStatus('نوقف بعد هالمحاولة...'); }} />
              {!!status && <Text style={s.statusText} accessibilityLiveRegion="polite">{status}</Text>}
            </>
          ) : (
            <Pressable onPress={hunt} disabled={busy} accessibilityRole="button" style={({ pressed }) => [busy && { opacity: 0.55 }, pressed && { opacity: 0.85 }]}>
              <LinearGradient colors={isDark ? ['#a04cff', '#5a2cf0'] : ['#a04cff', '#6a2ce0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.3 }} style={s.huntBtn}>
                <Icon name="target" size={22} color="#fff" stroke={2.2} />
                <Text style={s.huntBtnT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{`دوّر (حد أقصى ${huntMax} محاولات)`}</Text>
              </LinearGradient>
            </Pressable>
          )}
            {tries.length > 0 && (
              <View style={s.ipBox}>
                {tries.map(t => (
                  <View key={t.n} style={s.tryRow}>
                    <Text style={[s.tryMs, { color: goalUsed !== null && huntHit(t, goalUsed) ? K.green : t.median !== undefined && base !== undefined && t.median < base ? K.blue : K.text }]}>
                      {t.median !== undefined ? `${t.median}ms` : '—'}{t.loss >= 20 ? ` · فقد ${t.loss}%` : ''}
                      {t.down !== undefined ? <Text style={[s.tryDown, fastest?.n === t.n && { color: K.green }]}>{`  ·  ${t.down} Mbps`}</Text> : null}
                    </Text>
                    <Text style={s.tryIp} numberOfLines={1}>{t.n}. {t.ip ?? 'ما قرينا الآي بي'}{t.changed === false ? ' (نفسه)' : ''}</Text>
                  </View>
                ))}
              </View>
            )}
            {huntEnd === 'hit' && <Text style={[s.verdict, { color: K.green }]}>✓ لقينا آي بي ممتاز: {tries[tries.length - 1]?.median}ms — العب عليه</Text>}
            {huntEnd === 'max' && (
              <Text style={s.note}>
                ما وصلنا {goalUsed && typeof goalUsed !== 'number' ? `آي بي أحسن من اللي كان (${autoTarget(goalUsed)}ms)` : `${goalUsed}ms`} بعد {tries.length} محاولات{best ? ` — أفضل رقم طلع ${best.median}ms (محاولة ${best.n})` : ''}. البنق يعتمد على البرج والشركة أكثر من الآي بي — جرّب بعد شوي، أو ارفع الهدف.
              </Text>
            )}
            {huntEnd === 'stuck' && (
              <Text style={s.note}>
                الشركة ترجّع نفس الآي بي مع القطع السريع — {canReboot ? 'استخدم «أعد تشغيل الراوتر» تحت، أو جرّب بعد ٥–١٠ دقايق.' : 'جرّب بعد ٥–١٠ دقايق.'}
              </Text>
            )}
            {huntEnd === 'cancel' && <Text style={s.note}>وقفنا — أنت الحين على آخر آي بي.</Text>}
            {!!guard && !hunting && (
              <View style={s.guardBox}>
                <Text style={s.guardTxt}>
                  🛡️ آي بيك محمي لين {new Date(guard.until).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' })}
                  {guard.ms !== undefined ? ` (${guard.ms}ms)` : ''} — التطبيق ما يسوي شي تلقائي يقطع الاتصال (الحارس، الإصلاح، الصيانة). لو النت طاح ترجع تشتغل عادي.
                </Text>
                <Pressable hitSlop={8} onPress={() => { clearIpGuard(info!.id).catch(() => {}); setGuard(null); }}>
                  <Text style={s.guardOff}>شيل الحماية</Text>
                </Pressable>
              </View>
            )}
            {!!fastest && !hunting && (
              <Text style={s.note}>📶 أسرع تنزيل: {fastest.down} Mbps (محاولة {fastest.n}{fastest.median !== undefined ? ` · بنق ${fastest.median}ms` : ''}){fastest.n === tries[tries.length - 1]?.n ? ' — وهو اللي أنت عليه الحين' : ''}</Text>
            )}
        </NeonCard>
      )}

      <View style={s.info}>
        <PG n="info" size={22} color={K.blue} w={2.1} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={s.infoT}>الآي بي العام نقرأه من جوالك — لو جوالك مو متصل بواي فاي الراوتر، بيطلع آي بي شريحة الجوال بداله.</Text>
          <Text style={s.infoT}>يفيد لو لعبة أو موقع حاط عليك حظر مؤقت، أو النت علق على مسار بطيء.</Text>
        </View>
      </View>
    </WavePage>
  );
}

const PANEL = { backgroundColor: isDark ? '#07143c' : '#ffffff', borderRadius: 19, borderWidth: 1.2, borderColor: isDark ? '#2b4488' : '#cfdcf5' };
const s = sheet({
  ips: { flexDirection: 'row-reverse', gap: 10 },
  ipCard: { ...PANEL, flex: 1, minWidth: 0, minHeight: 82, paddingHorizontal: 8, paddingVertical: 10, gap: 4, alignItems: 'center', justifyContent: 'center' },
  ipHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, alignSelf: 'stretch' },
  ipLbl: { color: K.sub, fontSize: 13, lineHeight: 21, fontWeight: '700', textAlign: 'right' },
  ip: { color: K.text, fontSize: 17, lineHeight: 25, fontFamily: FONT.numSemi, textAlign: 'center', alignSelf: 'stretch' },
  ipOld: { color: K.muted, fontSize: 12.5, lineHeight: 18, fontFamily: FONT.numSemi, textDecorationLine: 'line-through', textAlign: 'center', alignSelf: 'stretch' },
  checkRow: { ...PANEL, flexDirection: 'row-reverse', alignItems: 'center', gap: 11, paddingHorizontal: 13, paddingVertical: 10 },
  check: { width: 27, height: 27, borderRadius: 8, borderWidth: 1.8, borderColor: isDark ? '#7f90cc' : '#7a86b8', alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: isDark ? '#4a5cff' : '#1565f0', borderColor: isDark ? '#8fa0ff' : '#1565f0' },
  checkT: { color: K.text, fontSize: 14.5, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  checkS: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  hunt: { paddingHorizontal: 13, paddingTop: 12, paddingBottom: 14, gap: 11 },
  huntHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  huntT: { flex: 1, minWidth: 0, color: K.text, fontSize: 18, lineHeight: 28, fontWeight: '800', textAlign: 'right' },
  body: { color: K.sub, fontSize: 13, lineHeight: 21, fontWeight: '500', textAlign: 'right' },
  pills: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  pill: { flexGrow: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 13, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 10, paddingVertical: 7 },
  pillT: { color: K.text, fontSize: 13, lineHeight: 21, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  ask: { color: K.text, fontSize: 13, lineHeight: 21, fontWeight: '700', textAlign: 'right' },
  huntBtn: { minHeight: 49, borderRadius: 25, borderWidth: isDark ? 1 : 0, borderColor: '#d9b8ff', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 16 },
  huntBtnT: { flexShrink: 1, color: '#ffffff', fontSize: 16, lineHeight: 25, fontWeight: '800', textAlign: 'center' },
  ipBox: { backgroundColor: K.inner, borderColor: K.innerLine, borderWidth: 1.2, borderRadius: 14, padding: 11, gap: 9 },
  statusText: { color: K.blue, fontSize: 13, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  err: { color: K.red, fontSize: 13, textAlign: 'right', lineHeight: 21 },
  verdict: { fontWeight: '800', fontSize: 15, textAlign: 'right', lineHeight: 24 },
  note: { color: K.sub, fontSize: 12.5, textAlign: 'right', lineHeight: 20 },
  tryRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tryIp: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '700', flexShrink: 1, fontVariant: ['tabular-nums'] },
  tryMs: { fontSize: 14, lineHeight: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tryDown: { color: K.sub, fontSize: 12.5, fontWeight: '700' },
  guardBox: { backgroundColor: isDark ? '#07382c' : '#ecf9f2', borderColor: isDark ? '#1c8f57' : '#a6dfc2', borderWidth: 1.2, borderRadius: 13, padding: 10, gap: 6 },
  guardTxt: { color: K.green, fontSize: 12.5, fontWeight: '700', textAlign: 'right', lineHeight: 20 },
  guardOff: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'left', textDecorationLine: 'underline' },
  cmpRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  cmpLbl: { flex: 1.6, color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  cmpUnit: { color: K.muted, fontSize: 11, fontWeight: '600' },
  cmpVal: { flex: 1, color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  cmpHead: { color: K.muted, fontSize: 11.5, fontWeight: '700' },
  info: { ...PANEL, flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 9, padding: 12 },
  infoT: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
});
