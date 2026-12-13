// Kochmodus: Vollbild, ein Schritt pro Seite (Wischen), Timer, Bildschirm bleibt an.
import { formatIngredient, findDuration, formatClock, formatDecimal } from '../lib/quantity.js';
import { icon } from '../ui/icons.js';
import { esc, h, haptic, animate, EASE } from '../ui/util.js';
import { startTimer, findTimer, remaining, onTimersChange } from '../ui/timers.js';

let wakeLock = null;
let active = null;

async function lockScreen() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener?.('release', () => (wakeLock = null));
      return true;
    }
  } catch { /* nicht erlaubt */ }
  return false;
}

function onVisible() {
  if (active && !document.hidden && !wakeLock) lockScreen();
}
document.addEventListener('visibilitychange', onVisible);

export const isCookOpen = () => !!active;

export async function openCook(r, factor = 1) {
  if (active) return;
  const steps = r.steps || [];
  const servings = (r.servings || 1) * factor;
  const pages = [
    `<section class="cook-page cook-ings">
      <div class="cook-kicker">Bereitlegen · ${esc(formatDecimal(servings, 1))} ${servings === 1 ? 'Portion' : 'Portionen'}</div>
      <h2>Zutaten</h2>
      <ul>${(r.ingredients || [])
        .map((ing) => {
          const x = formatIngredient(ing, factor);
          return `<li><b>${esc(x.qty)}</b><span>${esc(x.name)}${x.note ? ` <small>${esc(x.note)}</small>` : ''}</span></li>`;
        })
        .join('')}</ul>
    </section>`,
    ...steps.map((s, i) => {
      const d = findDuration(s.text);
      const key = `${r.id}:${s.id || i}`;
      return `<section class="cook-page">
        <div class="cook-kicker">Schritt ${i + 1} von ${steps.length}</div>
        <p class="cook-text">${esc(s.text)}</p>
        ${d ? `<button type="button" class="cook-timer" data-key="${esc(key)}" data-sec="${d.seconds}" data-label="${esc(d.label)}">${icon('timer')}<b>${formatClock(d.seconds)}</b><span>Timer starten</span></button>` : ''}
      </section>`;
    }),
    `<section class="cook-page cook-done">
      <div class="cook-done-ic">${icon('sparkles')}</div>
      <h2>Guten Appetit!</h2>
      <p>${esc(r.title)} ist fertig.</p>
      <button type="button" class="cook-finish">Kochmodus beenden</button>
    </section>`,
  ];
  const el = h(`<div class="cook" role="dialog" aria-modal="true" aria-label="Kochmodus">
    <header class="cook-head">
      <button type="button" class="round-btn cook-close" aria-label="Kochmodus beenden">${icon('x')}</button>
      <div class="cook-title">${esc(r.title)}</div>
      <div class="cook-count"></div>
    </header>
    <div class="cook-track">${pages.join('')}</div>
    <footer class="cook-foot">
      <button type="button" class="cook-nav prev" aria-label="Zurück">${icon('chevronLeft')}</button>
      <div class="cook-dots">${pages.map(() => '<i></i>').join('')}</div>
      <button type="button" class="cook-nav next" aria-label="Weiter">${icon('chevronRight')}</button>
    </footer>
  </div>`);
  document.body.appendChild(el);
  const track = el.querySelector('.cook-track');
  const dots = [...el.querySelectorAll('.cook-dots i')];
  const count = el.querySelector('.cook-count');
  let idx = -1;
  const setIdx = (i) => {
    if (i === idx) return;
    idx = i;
    dots.forEach((d, j) => d.classList.toggle('on', j === i));
    count.textContent = i === 0 ? 'Zutaten' : i <= steps.length ? `${i} / ${steps.length}` : 'Fertig';
    el.querySelector('.prev').disabled = i === 0;
    el.querySelector('.next').disabled = i === pages.length - 1;
  };
  setIdx(0);
  let raf = 0;
  track.addEventListener(
    'scroll',
    () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const i = Math.round(track.scrollLeft / track.clientWidth);
        if (i !== idx) {
          haptic();
          setIdx(i);
        }
      });
    },
    { passive: true },
  );
  const go = (d) => {
    const i = Math.max(0, Math.min(pages.length - 1, idx + d));
    track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
  };
  el.querySelector('.prev').addEventListener('click', () => go(-1));
  el.querySelector('.next').addEventListener('click', () => go(1));
  const keys = (e) => {
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', keys);

  const updateTimers = () => {
    for (const b of el.querySelectorAll('.cook-timer')) {
      const t = findTimer(b.dataset.key);
      b.classList.toggle('running', !!t && !t.done);
      b.querySelector('b').textContent = formatClock(t ? remaining(t) : Number(b.dataset.sec));
      b.querySelector('span').textContent = t ? (t.done ? 'Fertig' : t.paused ? 'Pausiert' : 'Läuft …') : 'Timer starten';
    }
  };
  const off = onTimersChange(updateTimers);
  updateTimers();
  el.addEventListener('click', (e) => {
    const tb = e.target.closest('.cook-timer');
    if (tb) {
      startTimer({ key: tb.dataset.key, label: `${tb.dataset.label} · ${r.title}`, seconds: Number(tb.dataset.sec), recipe: r.id });
      updateTimers();
    }
    if (e.target.closest('.cook-close, .cook-finish')) close();
  });

  const locked = await lockScreen();
  el.classList.toggle('no-wakelock', !locked);
  active = { el };
  document.body.classList.add('cook-on');
  animate(el, [{ opacity: 0, transform: 'translateY(40px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 560, easing: EASE.open, fill: 'none' });

  async function close() {
    if (!active) return;
    active = null;
    off();
    document.removeEventListener('keydown', keys);
    document.body.classList.remove('cook-on');
    try {
      if (wakeLock) await wakeLock.release();
    } catch { /* egal */ }
    wakeLock = null;
    await animate(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(40px) scale(.98)' }], { duration: 420, easing: EASE.close }).done;
    el.remove();
  }
}
