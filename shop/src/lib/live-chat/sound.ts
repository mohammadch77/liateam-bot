/**
 * Audible notification chime for incoming live-chat messages.
 * Priority:
 *  1. Inside Android Support APK: invokes native `AvinaAndroidBridge.playAlertSound()` for reliable sound.
 *  2. Web / PWA: plays bundled `/sounds/notify.wav` via HTMLAudioElement.
 *  3. Fallback: Web Audio API two-note chime if WAV playback is unavailable.
 */
let audioCtx: AudioContext | null = null;
let sharedAudio: HTMLAudioElement | null = null;
let unlockBound = false;

function ensureAudioUnlocked(): void {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;
  const unlock = () => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }
      }
      if (!sharedAudio) {
        sharedAudio = new Audio('/sounds/notify.wav');
        sharedAudio.preload = 'auto';
      }
    } catch {
      // ignore
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
}

if (typeof window !== 'undefined') {
  ensureAudioUnlocked();
}

function playWebAudioFallback(variant: 'visitor' | 'operator'): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';

    if (variant === 'operator') {
      osc.frequency.setValueAtTime(880, now); // A5
      osc.frequency.setValueAtTime(1174.66, now + 0.11); // D6
      osc.frequency.setValueAtTime(1318.51, now + 0.22); // E6
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.46);
    } else {
      osc.frequency.setValueAtTime(659.25, now); // E5
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  } catch {
    // ignore audio errors
  }
}

export function playChatChime(variant: 'visitor' | 'operator' = 'visitor'): void {
  if (typeof window === 'undefined') return;
  ensureAudioUnlocked();

  // 1) Android native bridge plays bundled raw WAV directly through MediaPlayer
  if (variant === 'operator') {
    const bridge = (window as unknown as { AvinaAndroidBridge?: { playAlertSound?: () => void } }).AvinaAndroidBridge;
    if (bridge?.playAlertSound) {
      try {
        bridge.playAlertSound();
        return;
      } catch {
        // fall through to web audio
      }
    }
  }

  // 2) HTML5 Audio using bundled /sounds/notify.wav
  try {
    if (!sharedAudio) {
      sharedAudio = new Audio('/sounds/notify.wav');
      sharedAudio.preload = 'auto';
    }
    sharedAudio.volume = variant === 'operator' ? 0.9 : 0.45;
    sharedAudio.currentTime = 0;
    const p = sharedAudio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        playWebAudioFallback(variant);
      });
    }
    return;
  } catch {
    // fall through
  }

  // 3) Fallback WebAudio oscillator
  playWebAudioFallback(variant);
}
