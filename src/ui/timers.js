// Küchen-Timer: laufen über die Uhrzeit (Endzeitpunkt), damit sie auch nach dem Wegwischen stimmen.
// Anzeige als schwebende Leiste über der Tab-Leiste, am Ende Ton + Haptik + Hinweis.
import { formatClock } from '../lib/quantity.js';
import { esc, h, haptic, animate, EASE } from './util.js';
import { icon } from './icons.js';

const timers = [];
let bar = null;
let tick = 0;
let audio = null;
const listeners = new Set();

export function onTimersChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn(timers);
}

/** AudioContext beim Antippen freischalten (iOS spielt sonst keinen Ton) */
function unlockAudio() {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    // stummer Mini-Ton, damit iOS den Kontext freigibt
    const o = audio.createOscillator();
    const g = audio.createGain();
    g.gain.value = 0.0001;
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.02);
  } catch { /* kein Ton möglich */ }
}

function beep() {
  if (!audio) return;
  try {
    const t0 = audio.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      for (const [f, d] of [[880, 0], [1318.5, 0.16]]) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        const s = t0 + i * 0.9 + d;
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.35, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.5);
        o.connect(g).connect(audio.destination);
        o.start(s);
        o.stop(s + 0.55);
      }
    }
  } catch { /* egal */ }
}

export function remaining(t) {
  if (t.paused) return t.left;
  return Math.max(0, (t.endAt - Date.now()) / 1000);
}

export function findTimer(key) {
  return timers.find((t) => t.key === key) || null;
}

/** Timer starten (key verhindert doppelte Timer für denselben Schritt) */
export function startTimer({ key, label, seconds, recipe }) {
  unlockAudio();
  haptic();
  let t = findTimer(key);
  if (t) {
    if (t.paused) resume(t);
    return t;
  }
  t = { key, label, recipe, total: seconds, endAt: Date.now() + seconds * 1000, paused: false, left: seconds, done: false, ringing: false };
  timers.push(t);
  render();
  ensureTick();
  emit();
  return t;
}

export function pause(t) {
  if (t.paused || t.done) return;
  t.left = remaining(t);
  t.paused = true;
  render();
  emit();
}

export function resume(t) {
  if (!t.paused) return;
  t.endAt = Date.now() + t.left * 1000;
  t.paused = false;
  render();
  ensureTick();
  emit();
}

export function stopTimer(t) {
  const i = timers.indexOf(t);
  if (i >= 0) timers.splice(i, 1);
  render();
  emit();
}

function ensureTick() {
  if (tick) return;
  tick = setInterval(update, 250);
}

function update() {
  let anyRunning = false;
  for (const t of timers) {
    if (!t.paused && !t.done) {
      anyRunning = true;
      if (remaining(t) <= 0) finish(t);
    }
  }
  renderTimes();
  if (!anyRunning && !timers.some((t) => t.ringing)) {
    clearInterval(tick);
    tick = 0;
  }
}

function finish(t) {
  t.done = true;
  t.ringing = true;
  beep();
  haptic();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  render();
  emit();
  // Ton wiederholen, bis jemand „Fertig“ tippt (höchstens 1 Minute)
  let n = 0;
  t.ringTimer = setInterval(() => {
    if (!t.ringing || ++n > 20) {
      clearInterval(t.ringTimer);
      return;
    }
    beep();
  }, 3000);
}

function dismiss(t) {
  t.ringing = false;
  clearInterval(t.ringTimer);
  stopTimer(t);
}

function ensureBar() {
  if (bar) return bar;
  bar = h('<div class="timerbar" aria-live="polite"></div>');
  document.body.appendChild(bar);
  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const t = timers.find((x) => x.key === btn.closest('[data-key]').dataset.key);
    if (!t) return;
    haptic();
    const act = btn.dataset.act;
    if (act === 'toggle') (t.paused ? resume : pause)(t);
    else if (act === 'stop') (t.ringing ? dismiss : stopTimer)(t);
  });
  return bar;
}

function render() {
  const el = ensureBar();
  const wasEmpty = !el.classList.contains('show');
  el.innerHTML = timers
    .map(
      (t) => `<div class="timer-pill${t.done ? ' done' : ''}${t.paused ? ' paused' : ''}" data-key="${esc(t.key)}">
        <span class="timer-ic">${icon('timer')}</span>
        <span class="timer-txt"><b class="timer-time">${formatClock(remaining(t))}</b><small>${esc(t.done ? 'Fertig! ' + t.label : t.label)}</small></span>
        ${t.done ? '' : `<button type="button" class="timer-btn" data-act="toggle" aria-label="${t.paused ? 'Weiter' : 'Pause'}">${icon(t.paused ? 'play' : 'pause')}</button>`}
        <button type="button" class="timer-btn${t.done ? ' ok' : ''}" data-act="stop" aria-label="${t.done ? 'Fertig' : 'Timer beenden'}">${t.done ? 'OK' : icon('x')}</button>
      </div>`,
    )
    .join('');
  el.classList.toggle('show', timers.length > 0);
  if (wasEmpty && timers.length) animate(el, [{ opacity: 0, transform: 'translateY(16px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: EASE.open, fill: 'none' });
}

function renderTimes() {
  if (!bar) return;
  for (const t of timers) {
    const n = bar.querySelector(`[data-key="${CSS.escape(t.key)}"] .timer-time`);
    if (n) n.textContent = formatClock(remaining(t));
  }
  emit();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && timers.length) update();
});

export function allTimers() {
  return timers;
}
