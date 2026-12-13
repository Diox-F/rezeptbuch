import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { SPLASH_SIZES } from './scripts/splash-sizes.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Startbilder (iOS) in den <head> schreiben
function splashLinks() {
  const tags = [];
  for (const s of SPLASH_SIZES) {
    for (const mode of ['light', 'dark']) {
      tags.push(
        `<link rel="apple-touch-startup-image" media="screen and (device-width: ${s.w}px) and (device-height: ${s.h}px) and (-webkit-device-pixel-ratio: ${s.r}) and (orientation: portrait) and (prefers-color-scheme: ${mode})" href="splash/${mode}-${s.w * s.r}x${s.h * s.r}.png" />`,
      );
    }
  }
  return {
    name: 'splash-links',
    transformIndexHtml: (html) => html.replace('<!--SPLASH-->', tags.join('\n    ')),
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [splashLinks()],
  build: {
    target: ['safari15', 'chrome100'],
    assetsInlineLimit: 0,
    cssMinify: true,
  },
  server: { host: true },
});
