/**
 * RP DRAFT KING — Sound effects + haptics.
 * Sounds are synthesized with the Web Audio API, so no audio files are needed.
 * (Background music is separate — see the music player.)
 */

 const STORAGE_KEY = 'rpdk:sfx';
 let audioCtx = null;
 
 export function isSoundEnabled() {
   try {
     return localStorage.getItem(STORAGE_KEY) !== 'off';
   } catch {
     return true;
   }
 }
 
 export function setSoundEnabled(enabled) {
   try {
     localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
   } catch {
     /* storage unavailable (private mode) — ignore */
   }
 }
 
 function getCtx() {
   if (typeof window === 'undefined') return null;
   if (!audioCtx) {
     const AC = window.AudioContext || window.webkitAudioContext;
     if (!AC) return null;
     audioCtx = new AC();
   }
   if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
   return audioCtx;
 }
 
 /** Call once from any tap/click so iOS allows sound later (e.g. for AI moves). */
 export function unlockAudio() {
   getCtx();
 }
 
 function tone(freq, { duration = 0.1, type = 'sine', gain = 0.15, delay = 0, slideTo = null } = {}) {
   const ctx = getCtx();
   if (!ctx) return;
   const t0 = ctx.currentTime + delay;
   const osc = ctx.createOscillator();
   const amp = ctx.createGain();
   osc.type = type;
   osc.frequency.setValueAtTime(freq, t0);
   if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
   amp.gain.setValueAtTime(0.0001, t0);
   amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
   amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
   osc.connect(amp).connect(ctx.destination);
   osc.start(t0);
   osc.stop(t0 + duration + 0.02);
 }
 
 const play = (fn) => (...args) => {
   if (!isSoundEnabled()) return;
   try {
     fn(...args);
   } catch {
     /* never let audio break the game */
   }
 };
 
 export const sfx = {
   select: play(() => tone(660, { duration: 0.06, gain: 0.08 })),
   move: play(() => tone(240, { duration: 0.09, type: 'triangle', gain: 0.22, slideTo: 150 })),
   capture: play((count = 1) => {
     tone(520, { duration: 0.08, type: 'square', gain: 0.1 });
     tone(300, { duration: 0.14, type: 'triangle', gain: 0.2, delay: 0.07, slideTo: 160 });
     for (let i = 1; i < count; i++) {
       tone(520 + i * 120, { duration: 0.08, type: 'square', gain: 0.08, delay: 0.1 * i + 0.1 });
     }
   }),
   king: play(() => {
     [523, 659, 784, 1046].forEach((f, i) => tone(f, { duration: 0.16, type: 'triangle', gain: 0.14, delay: i * 0.08 }));
   }),
   invalid: play(() => tone(140, { duration: 0.12, type: 'square', gain: 0.07 })),
   win: play(() => {
     [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
       tone(f, { duration: 0.22, type: 'triangle', gain: 0.16, delay: i * 0.12 })
     );
   }),
   lose: play(() => {
     [392, 349, 311, 262].forEach((f, i) => tone(f, { duration: 0.3, type: 'sine', gain: 0.16, delay: i * 0.18 }));
   }),
 };
 
 /** Haptic feedback (Android / supported browsers; silently ignored elsewhere). */
 export function vibrate(pattern = 40) {
   try {
     if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern);
   } catch {
     /* ignore */
   }
 }