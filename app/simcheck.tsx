/** «فحص شريحتي» — الجوال نفسه بدون راوتر: الشبكة واللعب والمقاطع + «جاهز للعب؟» (حسن ٢ يناير ٢٠٢٧) */
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ScenePage } from '../src/ui/SceneKit';
import { DetailCard, GradeRow, ReadyCard, StartCard, TipCard, type Step } from '../src/ui/SimKit';
import { DeviceDriver, ensureCellPermission } from '../src/drivers/device';
import { cellModuleAvailable, cellNative } from '../modules/bandly-cell/src';
import { measureUrl, regionUrls, selectedRegion, type LatencyResult } from '../src/utils/latency';
import { lightDownload } from '../src/utils/speedtest';
import { judgeSim, type SimSignal } from '../src/utils/simCheckCore';

const ANDROID = Platform.OS === 'android';
const ON_WIFI = 'جوالك على الواي فاي. اقفله من الإعدادات وارجع، وإلا بنقيس الراوتر بدل شريحتك.';
/** الآيفون والنسخ القديمة ما يقولون ← false، والتنبيه مكتوب في البطاقة */
function onWifi(): boolean {
  try { return ANDROID && cellModuleAvailable() && !!cellNative().wifiInfo?.().connected; } catch { return false; }
}
async function readSim(): Promise<SimSignal | null> {
  if (!ANDROID || !cellModuleAvailable()) return null;
  try { return (await ensureCellPermission()) ? await new DeviceDriver().getSignal() : null; } catch { return null; }
}

export default function SimCheck() {
  const [step, setStep] = useState<number | null>(null);
  const [gameBusy, setGameBusy] = useState(false);
  const [warn, setWarn] = useState('');
  const [res, setRes] = useState<{ sig: SimSignal | null; lat: LatencyResult; down: number | null; region: string } | null>(null);
  const [ready, setReady] = useState<LatencyResult | null>(null);
  /** رقم الفحص الحالي — الإيقاف أو الخروج يغيّره فتنرمي نتيجة القديم */
  const turn = useRef(0);
  useEffect(() => () => { turn.current = -1; }, []);

  const start = async () => {
    if (onWifi()) { setWarn(ON_WIFI); return; }
    const me = ++turn.current, dead = () => turn.current !== me;
    setWarn(''); setRes(null); setReady(null); setStep(0);
    const sig = await readSim();
    if (dead()) return;
    setStep(1);
    const reg = await selectedRegion();
    const lat = await measureUrl(regionUrls(reg), 25, 2000);
    if (dead()) return;
    setStep(2);
    const d = await lightDownload(dead).catch(() => null);
    if (dead()) return;
    setStep(null); setReady(lat);
    setRes({ sig, lat, down: d && d > 0 ? d : null, region: reg.name });
  };
  const stop = () => { turn.current++; setStep(null); };
  /** بنق بس، بدون تحميل */
  const quick = async () => {
    if (onWifi()) { setWarn(ON_WIFI); return; }
    const me = ++turn.current;
    setWarn(''); setGameBusy(true); setStep(null);
    const lat = await measureUrl(regionUrls(await selectedRegion()), 60, 2000);
    if (turn.current === -1) return;
    setGameBusy(false);
    if (turn.current === me) setReady(lat);
  };

  const texts = [ANDROID ? 'نقرأ الإشارة و5G' : 'نجهّز الفحص', 'نقيس البنق والتذبذب', 'نقيس التحميل'];
  const steps: Step[] | null = step === null ? null : texts.map((text, i) => ({ text, state: i < step ? 'done' : i === step ? 'run' : 'wait' }));
  const v = res && judgeSim(res);
  const startCard = <StartCard steps={steps} warn={warn} android={ANDROID} again={!!res} onStart={start} onStop={stop} />;
  return (
    <ScenePage art="best" title="فحص شريحتي" sub="وش تقدر تسوي بشبكتك الحين؟" icon={null}>
      {v && <><GradeRow v={v} /><TipCard text={v.tip} /></>}
      {!res && startCard}
      <ReadyCard lat={ready} busy={gameBusy} off={step !== null} onPress={quick} />
      {res && <DetailCard {...res} />}
      {res && startCard}
    </ScenePage>
  );
}
