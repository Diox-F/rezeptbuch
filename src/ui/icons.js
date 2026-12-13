// Icons aus lucide-static (ISC-Lizenz), beim Bauen als Text eingebettet.
import heart from 'lucide-static/icons/heart.svg?raw';
import plus from 'lucide-static/icons/plus.svg?raw';
import minus from 'lucide-static/icons/minus.svg?raw';
import search from 'lucide-static/icons/search.svg?raw';
import chevronLeft from 'lucide-static/icons/chevron-left.svg?raw';
import chevronRight from 'lucide-static/icons/chevron-right.svg?raw';
import clock from 'lucide-static/icons/clock.svg?raw';
import users from 'lucide-static/icons/users.svg?raw';
import flame from 'lucide-static/icons/flame.svg?raw';
import share from 'lucide-static/icons/share.svg?raw';
import trash from 'lucide-static/icons/trash-2.svg?raw';
import pencil from 'lucide-static/icons/pencil.svg?raw';
import timer from 'lucide-static/icons/timer.svg?raw';
import check from 'lucide-static/icons/check.svg?raw';
import cart from 'lucide-static/icons/shopping-cart.svg?raw';
import basket from 'lucide-static/icons/shopping-basket.svg?raw';
import settings from 'lucide-static/icons/settings.svg?raw';
import book from 'lucide-static/icons/book-open.svg?raw';
import chef from 'lucide-static/icons/chef-hat.svg?raw';
import x from 'lucide-static/icons/x.svg?raw';
import ellipsis from 'lucide-static/icons/ellipsis.svg?raw';
import camera from 'lucide-static/icons/camera.svg?raw';
import image from 'lucide-static/icons/image-plus.svg?raw';
import download from 'lucide-static/icons/download.svg?raw';
import upload from 'lucide-static/icons/upload.svg?raw';
import sun from 'lucide-static/icons/sun.svg?raw';
import moon from 'lucide-static/icons/moon.svg?raw';
import info from 'lucide-static/icons/info.svg?raw';
import play from 'lucide-static/icons/play.svg?raw';
import pause from 'lucide-static/icons/pause.svg?raw';
import rotate from 'lucide-static/icons/rotate-ccw.svg?raw';
import sparkles from 'lucide-static/icons/sparkles.svg?raw';
import utensils from 'lucide-static/icons/utensils.svg?raw';
import listChecks from 'lucide-static/icons/list-checks.svg?raw';
import squarePlus from 'lucide-static/icons/square-plus.svg?raw';

const RAW = {
  heart, plus, minus, search, chevronLeft, chevronRight, clock, users, flame, share, trash, pencil, timer,
  check, cart, basket, settings, book, chef, x, ellipsis, camera, image, download, upload, sun, moon, info,
  play, pause, rotate, sparkles, utensils, listChecks, squarePlus,
};

const cache = {};

/** SVG-Text eines Icons (aria-hidden, Größe über CSS) */
export function icon(name, cls = '') {
  const key = name + '|' + cls;
  if (cache[key]) return cache[key];
  const raw = RAW[name];
  if (!raw) return '';
  const svg = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s(width|height)="24"/g, '')
    .replace(/\sclass="[^"]*"/, '')
    .replace('<svg', `<svg class="ic ${cls}" aria-hidden="true" focusable="false"`)
    .trim();
  cache[key] = svg;
  return svg;
}
