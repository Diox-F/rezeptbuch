# Rezeptbuch

Rezept-App fürs iPhone als Home-Bildschirm-App (PWA): Rezepte mit Fotos und Mengen, Portionen-Umrechnung, Einkaufsliste, Kochmodus mit Timern. Läuft offline, alle Daten bleiben auf dem Gerät (Backup über die Einstellungen).

**App:** https://diox-f.github.io/rezeptbuch/
Installieren: Link in Safari öffnen → Teilen → „Zum Home-Bildschirm“.

## Entwickeln
- `npm install`
- `npm run dev` – Entwicklungsserver
- `npm test` – Unit-Tests (Mengen, Einkaufsliste)
- `npm run build` – baut `dist/` samt Service Worker
- `node tests/e2e/app.e2e.mjs` – Klicktest im iPhone-Format (braucht `npm run build` und Microsoft Edge), Bilder in `test-out/`
- `npm run assets` – Symbole, Startbilder und Startfoto-JPGs neu erzeugen
- `python scripts/render-photo.py` – Startfoto mit Blender (`pip install bpy==5.3.1`) rendern

Jeder Push auf `main` baut und veröffentlicht die App über GitHub Actions.

Technik: Vite, Vanilla-JS, IndexedDB, Service Worker. Icons: [Lucide](https://lucide.dev) (ISC). Nährwerte: Open Food Facts (ODbL).
