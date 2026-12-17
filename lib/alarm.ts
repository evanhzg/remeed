// The timer alarm: a chime generated with the Web Audio API (no asset), played
// three times over about 6 s, with a vibration where the device has one.
// iOS only lets audio start from a tap: `unlockAudio` runs on the Start tap.

import { Platform } from 'react-native';
import { create } from 'zustand';

type Ctx = AudioContext;
let ctx: Ctx | null = null;
let stopTimers: (() => void) | null = null;

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

/** Creates (once) and resumes the audio context. Call it inside a tap handler. */
export function unlockAudio(): void {
  if (!isWeb) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export const CHIMES = 3;
export const CHIME_EVERY_MS = 2000;
/** Notes of one chime (Hz): a rising major triad. */
const NOTES = [784, 988, 1175];

function chime(at: number) {
  if (!ctx) return;
  NOTES.forEach((hz, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    const t = at + i * 0.18;
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 1);
  });
}

/** One short chime: a rest or a timed exercise that ends. No banner: the screen says it. */
export function beep(): void {
  if (!isWeb) return;
  unlockAudio();
  chime((ctx?.currentTime ?? 0) + 0.02);
  navigator.vibrate?.(200);
}

type Ringing = { key: string; title: string } | null;
/** What rings now, for the Stop banner. */
export const useAlarm = create<{ ringing: Ringing }>(() => ({ ringing: null }));

/** Stops the sound and the banner. */
export function stopAlarm(): void {
  stopTimers?.();
  stopTimers = null;
  useAlarm.setState({ ringing: null });
  if (isWeb) navigator.vibrate?.(0);
}

/** Rings for a timer (one ring per `key`). */
export function ringAlarm(key: string, title: string): void {
  if (rung.has(key)) return;
  rung.add(key);
  stopAlarm();
  useAlarm.setState({ ringing: { key, title } });
  if (!isWeb) return;
  unlockAudio();
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  const handles: ReturnType<typeof setTimeout>[] = [];
  for (let i = 0; i < CHIMES; i++) {
    handles.push(
      setTimeout(() => {
        chime((ctx?.currentTime ?? 0) + 0.02);
        if (i > 0) navigator.vibrate?.([300, 150, 300]);
      }, i * CHIME_EVERY_MS),
    );
  }
  // The banner stays until Stop; the sound itself ends after the last chime.
  stopTimers = () => handles.forEach(clearTimeout);
}

const rung = new Set<string>();
