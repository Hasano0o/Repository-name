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

/**
 * صوت «اكتشف الأبراج» في صيد الإشارة — خفيف جداً: نقرة هادية كل ثانية وقت اللف،
 * و«بيب» أوضح شوي لما نلقى برج/خلية جديدة. يحترم وضع الصامت في الآيفون (ما يجبره).
 */
export class SweepSound {
  private soft: AudioPlayer | null = null;
  private found: AudioPlayer | null = null;

  async start() {
    try { await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }); } catch {}
    try { this.soft = createAudioPlayer(require('../../assets/sounds/beep-low.wav')); this.soft.volume = 0.08; } catch {}
    try { this.found = createAudioPlayer(require('../../assets/sounds/beep-mid.wav')); this.found.volume = 0.22; } catch {}
  }

  private play(p: AudioPlayer | null) {
    try { p?.seekTo(0).then(() => p?.play()).catch(() => {}); } catch {}
  }

  tick() { this.play(this.soft); }

  hit() {
    this.play(this.found);
    try { haptic.tick(); } catch {}
  }

  stop() {
    try { this.soft?.remove(); } catch {}
    try { this.found?.remove(); } catch {}
    this.soft = this.found = null;
  }
}
