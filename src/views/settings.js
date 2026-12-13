// Tab „Einstellungen“: Darstellung, Backup, Speicher, Startrezept, Installation, Lizenzen.
import { state, setSetting, exportBackup, importBackup, installSeed, counts, subscribe, recipeById } from '../lib/store.js';
import { storageInfo, requestPersist } from '../lib/db.js';
import { SEED_RECIPES } from '../seed.js';
import { icon } from '../ui/icons.js';
import { esc, haptic, toast, animate, EASE, isIOS, isStandalone, actionSheet } from '../ui/util.js';

export const APP_VERSION = __APP_VERSION__;

let root;

function fmtBytes(b) {
  if (b == null) return '–';
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

async function renderStorage() {
  const [c, s] = await Promise.all([counts(), storageInfo()]);
  const el = root.querySelector('.storage');
  el.innerHTML = `
    <div class="row"><span>Rezepte</span><b>${c.recipes}</b></div>
    <div class="row"><span>Fotos</span><b>${c.images}</b></div>
    <div class="row"><span>Einkaufsliste</span><b>${c.shopping} ${c.shopping === 1 ? 'Eintrag' : 'Einträge'}</b></div>
    <div class="row"><span>Belegter Speicher</span><b>${fmtBytes(s.usage)}</b></div>
    <div class="row"><span>Vor Löschen geschützt</span><b>${s.persisted == null ? 'unbekannt' : s.persisted ? 'Ja' : 'Nein'}</b></div>`;
}

function applyThemeButtons() {
  for (const b of root.querySelectorAll('.seg button')) b.classList.toggle('on', b.dataset.theme === state.settings.theme);
}

async function doExport() {
  haptic();
  const data = await exportBackup();
  const json = JSON.stringify(data);
  const d = new Date();
  const name = `Rezeptbuch-Sicherung-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Rezeptbuch-Sicherung' });
      toast('Sicherung erstellt');
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(`Sicherung gespeichert (${fmtBytes(json.length)})`);
}

async function doImport(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const res = await importBackup(data);
    toast(`${res.recipes} ${res.recipes === 1 ? 'Rezept' : 'Rezepte'} eingelesen`);
    renderStorage();
  } catch (e) {
    console.error(e);
    toast(e && e.message && e.message.includes('Rezeptbuch') ? e.message : 'Die Datei konnte nicht gelesen werden.');
  }
}

export function mountSettings(el) {
  root = el;
  const ios = isIOS();
  el.innerHTML = `
    <header class="nav"><div class="nav-bg"></div><div class="nav-title">Einstellungen</div></header>
    <div class="scroller">
      <div class="large-title"><h1>Einstellungen</h1></div>

      <div class="group-label">Darstellung</div>
      <div class="group">
        <div class="seg" role="radiogroup" aria-label="Design">
          <button type="button" data-theme="light" role="radio">${icon('sun')}<span>Hell</span></button>
          <button type="button" data-theme="dark" role="radio">${icon('moon')}<span>Dunkel</span></button>
          <button type="button" data-theme="system" role="radio">${icon('settings')}<span>System</span></button>
        </div>
      </div>

      <div class="group-label">Sicherung</div>
      <div class="group">
        <button type="button" class="cell export-btn"><span class="cell-ic">${icon('upload')}</span><span class="cell-txt">Backup exportieren<small>Alle Rezepte mit Fotos als Datei sichern</small></span>${icon('chevronRight', 'cell-chev')}</button>
        <label class="cell import-btn"><span class="cell-ic">${icon('download')}</span><span class="cell-txt">Backup importieren<small>Gleiche Rezepte werden überschrieben, andere bleiben</small></span>${icon('chevronRight', 'cell-chev')}<input type="file" accept="application/json,.json" hidden></label>
      </div>
      <p class="group-foot">Deine Rezepte liegen nur auf diesem Gerät. Exportiere ab und zu ein Backup (zum Beispiel in die Dateien-App oder iCloud Drive).</p>

      <div class="group-label">Speicher</div>
      <div class="group storage"></div>

      <div class="group-label">Startrezept</div>
      <div class="group">
        <button type="button" class="cell seed-btn"><span class="cell-ic">${icon('rotate')}</span><span class="cell-txt">Startrezept wiederherstellen<small>„${esc(SEED_RECIPES[0].title)}“</small></span></button>
      </div>

      <div class="group-label">Installieren</div>
      <div class="group install">
        <div class="cell static"><span class="cell-ic">${icon('info')}</span><span class="cell-txt">${isStandalone() ? 'Läuft als App vom Home-Bildschirm' : 'Läuft gerade im Browser'}<small>${isStandalone() ? 'Vollbild und offline aktiv.' : 'Als App startet es im Vollbild und offline.'}</small></span></div>
        <ol class="steps-mini">
          ${ios
            ? `<li>Diese Seite in <b>Safari</b> öffnen.</li><li>Unten auf <b>Teilen</b> ${icon('share')} tippen.</li><li><b>Zum Home-Bildschirm</b> wählen und <b>Hinzufügen</b> tippen.</li><li>Ab jetzt über das Symbol „Rezepte“ starten.</li>`
            : `<li>Im Browser-Menü <b>App installieren</b> bzw. <b>Zum Startbildschirm hinzufügen</b> wählen.</li><li>Danach über das neue Symbol starten.</li>`}
        </ol>
      </div>

      <div class="group-label">Über</div>
      <div class="group">
        <div class="cell static"><span class="cell-txt">Rezeptbuch<small>Version ${esc(APP_VERSION)}</small></span></div>
        <details class="cell lic"><summary><span class="cell-txt">Lizenzen und Quellen</span>${icon('chevronRight', 'cell-chev')}</summary>
          <div class="lic-text">
            <p><b>Lucide Icons</b> (lucide-static) – ISC-Lizenz. Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.</p>
            <p>Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE.</p>
            <p><b>Nährwerte des Startrezepts:</b> berechnet aus Durchschnittswerten der Datenbank Open Food Facts (openfoodfacts.org), Open Database License (ODbL).</p>
            <p><b>Foto des Startrezepts</b> und App-Symbol: eigens für diese App erstellt.</p>
          </div>
        </details>
      </div>
      <div class="bottom-space"></div>
    </div>`;

  el.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme]');
    if (!b) return;
    haptic();
    setSetting('theme', b.dataset.theme);
  });
  el.querySelector('.export-btn').addEventListener('click', doExport);
  const fileInput = el.querySelector('.import-btn input');
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (f) doImport(f);
  });
  el.querySelector('.seed-btn').addEventListener('click', async () => {
    const exists = recipeById(SEED_RECIPES[0].id);
    if (exists) {
      const v = await actionSheet({
        message: 'Das Startrezept ist noch da. Auf den Originalzustand zurücksetzen?',
        options: [{ label: 'Zurücksetzen', value: true, destructive: true }],
      });
      if (!v) return;
    }
    await installSeed(SEED_RECIPES[0], exists ? exists.createdAt : Date.now());
    toast(exists ? 'Startrezept zurückgesetzt' : 'Startrezept wiederhergestellt');
    renderStorage();
  });
  subscribe((what) => {
    if (what === 'settings') applyThemeButtons();
    if (what === 'recipes' || what === 'all' || what === 'shopping') renderStorage();
  });
  applyThemeButtons();
  renderStorage();
}

export function onShowSettings() {
  renderStorage();
  requestPersist().then(() => renderStorage());
}
