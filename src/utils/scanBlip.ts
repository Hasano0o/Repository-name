import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import { haptic } from './haptic';

/** «بيب» + اهتزاز خفيف كل ما الرادار يلقط خلية جديدة وقت المسح */
export class ScanBlip {
  private p: AudioPlayer | null = null;
  private last = 0;

  async start() {
    try { await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }); } catch {}
    try { this.p = createAudioPlayer(require('../../assets/sounds/beep-high.wav')); } catch {}
  }

  hit(strong = false) {
    const now = Date.now();
    if (now - this.last < 250) return; // كذا خلية بنفس القراءة ← بيب وحدة
    this.last = now;
    try { this.p?.seekTo(0).then(() => this.p?.play()).catch(() => {}); } catch {}
    try { if (strong) haptic.success(); else haptic.tick(); } catch {}
  }

  stop() {
    try { this.p?.remove(); } catch {}
    this.p = null;
  }
}
