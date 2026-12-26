// The countdown used for both rest and timed exercises, and the ding.
// Times are compared with the clock, so a paused screen does not stretch them.

export const READY_SECONDS = 5;

export const startTimer = (seconds, now, extra = {}) => ({ ...extra, started: now, end: now + seconds * 1000 });
export const secondsLeft = (t, now) => Math.max(0, Math.ceil((t.end - now) / 1000));
export const secondsDone = (t, now) => Math.round((Math.min(now, t.end) - t.started) / 1000);
export const adjust = (t, seconds) => ({ ...t, end: t.end + seconds * 1000 });

let audio = null;

/** iPhone only allows sound that was set up during a tap, so call this from one. */
export function unlockSound() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return;
  audio ??= new AC();
  audio.resume();
}

/** A short, lower tone: the get-ready count is over, go. */
export function go() {
  if (!audio) return;
  audio.resume();
  const tone = audio.createOscillator(), gain = audio.createGain();
  tone.frequency.value = 880;
  gain.gain.value = 0.25;
  tone.connect(gain).connect(audio.destination);
  tone.start(audio.currentTime);
  tone.stop(audio.currentTime + 0.25);
}

/** The work timer that follows a get-ready one, timed from when that one ended. */
export const afterReady = t => startTimer(t.work, t.end, { kind: 'work', set: t.set, name: t.name });

/** A small bell: two tones that fade out. */
export function ding() {
  if (!audio) return;
  audio.resume();
  const at = audio.currentTime;
  for (const [frequency, volume] of [[1318.5, 0.3], [2637, 0.1]]) {
    const tone = audio.createOscillator(), gain = audio.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 1.1);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 1.2);
  }
}
