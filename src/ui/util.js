// Kleine Helfer: Escaping, Haptik, Toast, Aktionsblatt, Animation.
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// Kurven wie in der Lernzentrale: weich anfahren, weich landen
export const EASE = {
  open: 'cubic-bezier(.4,0,.16,1)',
  close: 'cubic-bezier(.45,0,.2,1)',
  fade: 'cubic-bezier(.22,.6,.3,1)',
  spring: 'cubic-bezier(.3,.7,.2,1)',
};

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Web-Animation mit Promise; bei „Bewegung reduzieren“ fast sofort */
export function animate(el, frames, opts) {
  const o = { fill: 'both', ...opts };
  if (reducedMotion()) o.duration = Math.min(o.duration || 0, 120);
  const a = el.animate(frames, o);
  a.done = a.finished.catch(() => {});
  return a;
}

export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------- Haptik (iOS 18+: Klick auf ein verstecktes Schalter-Label löst ein Tippen aus) ----------
let hapticLabel = null;
export function haptic() {
  try {
    if (navigator.vibrate && !/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      navigator.vibrate(8);
      return;
    }
    if (!hapticLabel) {
      hapticLabel = document.createElement('label');
      hapticLabel.className = 'haptic';
      hapticLabel.setAttribute('aria-hidden', 'true');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      hapticLabel.appendChild(input);
      document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
  } catch { /* egal */ }
}

// ---------- Toast ----------
let toastEl = null;
let toastTimer = 0;
export function toast(text, { action, onAction, duration = 2600 } = {}) {
  if (!toastEl) {
    toastEl = h('<div class="toast" role="status" aria-live="polite"><span class="toast-text"></span><button class="toast-btn" type="button"></button></div>');
    document.body.appendChild(toastEl);
  }
  toastEl.querySelector('.toast-text').textContent = text;
  const btn = toastEl.querySelector('.toast-btn');
  btn.hidden = !action;
  btn.textContent = action || '';
  btn.onclick = () => {
    hideToast();
    onAction && onAction();
  };
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  if (duration) toastTimer = setTimeout(hideToast, duration);
}
export function hideToast() {
  if (toastEl) toastEl.classList.remove('show');
}

// ---------- Aktionsblatt (wie iOS) ----------
/**
 * options: [{ label, value, destructive, icon }], title, message
 * Gibt den gewählten Wert zurück oder null (Abbrechen).
 */
export function actionSheet({ title = '', message = '', options = [], cancel = 'Abbrechen' }) {
  return new Promise((resolve) => {
    const el = h(`<div class="asheet" role="dialog" aria-modal="true">
      <div class="asheet-bg"></div>
      <div class="asheet-panel">
        <div class="asheet-group">
          ${title || message ? `<div class="asheet-head">${title ? `<b>${esc(title)}</b>` : ''}${message ? `<span>${esc(message)}</span>` : ''}</div>` : ''}
          ${options.map((o, i) => `<button type="button" class="asheet-btn${o.destructive ? ' destructive' : ''}" data-i="${i}">${o.icon ? icon(o.icon) : ''}<span>${esc(o.label)}</span></button>`).join('')}
        </div>
        <button type="button" class="asheet-btn asheet-cancel">${esc(cancel)}</button>
      </div>
    </div>`);
    document.body.appendChild(el);
    const panel = el.querySelector('.asheet-panel');
    const bg = el.querySelector('.asheet-bg');
    animate(bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: EASE.fade });
    animate(panel, [{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 480, easing: EASE.open });
    let closed = false;
    const close = async (value) => {
      if (closed) return;
      closed = true;
      animate(bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: EASE.close });
      await animate(panel, [{ transform: 'none' }, { transform: 'translateY(110%)' }], { duration: 340, easing: EASE.close }).done;
      el.remove();
      resolve(value);
    };
    bg.addEventListener('click', () => close(null));
    el.querySelector('.asheet-cancel').addEventListener('click', () => close(null));
    el.querySelectorAll('[data-i]').forEach((b) =>
      b.addEventListener('click', () => {
        haptic();
        close(options[Number(b.dataset.i)].value);
      }),
    );
  });
}

export async function confirmDestructive(title, message, label) {
  return (await actionSheet({ title, message, options: [{ label, value: true, destructive: true }] })) === true;
}

/** Text teilen (Teilen-Menü), sonst in die Zwischenablage */
export async function shareText(title, text) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'aborted';
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('In die Zwischenablage kopiert');
    return 'copied';
  } catch {
    toast('Teilen ist hier nicht möglich');
    return 'failed';
  }
}

export function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

/** Textfeld wächst mit dem Inhalt */
export function autoGrow(ta) {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 'px';
}
