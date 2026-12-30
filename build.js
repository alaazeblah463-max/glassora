import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import { collectStoreCatalog } from './store_catalog.js';

// ==================== CONFIG ====================
const SYS_TARGET  = parseInt(process.env.SYS_TARGET  || '100', 10);
const GAME_TARGET = parseInt(process.env.GAME_TARGET || '200', 10);
const OUT_SIZE    = parseInt(process.env.OUT_SIZE    || '1024', 10);
const FORMAT      = (process.env.FORMAT || 'png').toLowerCase();
const QUALITY     = parseInt(process.env.QUALITY     || '90', 10);
const OUT_DIR     = 'output';
const S           = 1024;
const G           = 768;
const FOLDER_SYS  = 'system_apps';
const FOLDER_GAME = 'ios_games';

// ==================== 100 SYSTEM APPS (نفس النسخة السابقة - نجحت) ====================
const SYSTEM_APPS = [
  { name: 'Weather', icon: 'mdi:weather-partly-cloudy' },
  { name: 'Clock', icon: 'mdi:clock-outline' },
  { name: 'Phone', icon: 'mdi:phone' },
  { name: 'Messages', icon: 'mdi:message-text' },
  { name: 'Camera', icon: 'mdi:camera' },
  { name: 'Photos', icon: 'mdi:image-multiple' },
  { name: 'Safari', icon: 'mdi:compass' },
  { name: 'Calendar', icon: 'mdi:calendar' },
  { name: 'Notes', icon: 'mdi:notebook' },
  { name: 'Reminders', icon: 'mdi:format-list-bulleted' },
  { name: 'Maps', icon: 'mdi:map-marker' },
  { name: 'Health', icon: 'mdi:heart-pulse' },
  { name: 'Wallet', icon: 'mdi:wallet' },
  { name: 'Calculator', icon: 'mdi:calculator' },
  { name: 'Compass', icon: 'mdi:compass-rose' },
  { name: 'Voice Memos', icon: 'mdi:microphone' },
  { name: 'Settings', icon: 'mdi:cog' },
  { name: 'Files', icon: 'mdi:folder' },
  { name: 'Contacts', icon: 'mdi:account-box' },
  { name: 'FaceTime', icon: 'mdi:video' },
  { name: 'Mail', icon: 'mdi:email' },
  { name: 'Measure', icon: 'mdi:ruler' },
  { name: 'Magnifier', icon: 'mdi:magnify-plus' },
  { name: 'Shortcuts', icon: 'mdi:flash' },
  { name: 'Screen Time', icon: 'mdi:timer-outline' },
  { name: 'App Store', icon: 'mdi:storefront' },
  { name: 'iTunes Store', icon: 'mdi:music-note-eighth' },
  { name: 'Apple Store', icon: 'mdi:shopping' },
  { name: 'Books', icon: 'mdi:book-open-page-variant' },
  { name: 'Podcasts', icon: 'mdi:podcast' },
  { name: 'TV', icon: 'mdi:television' },
  { name: 'Music', icon: 'mdi:music' },
  { name: 'Fitness', icon: 'mdi:run' },
  { name: 'Home', icon: 'mdi:home' },
  { name: 'Watch', icon: 'mdi:watch' },
  { name: 'Stocks', icon: 'mdi:chart-line' },
  { name: 'Translate', icon: 'mdi:translate' },
  { name: 'Pages', icon: 'mdi:file-document' },
  { name: 'Numbers', icon: 'mdi:file-table' },
  { name: 'Keynote', icon: 'mdi:presentation' },
  { name: 'GarageBand', icon: 'mdi:guitar-electric' },
  { name: 'iMovie', icon: 'mdi:movie-open' },
  { name: 'Tips', icon: 'mdi:lightbulb' },
  { name: 'Freeform', icon: 'mdi:draw' },
  { name: 'Journal', icon: 'mdi:book' },
  { name: 'AirDrop', icon: 'mdi:near-me' },
  { name: 'Bluetooth', icon: 'mdi:bluetooth' },
  { name: 'Wi-Fi', icon: 'mdi:wifi' },
  { name: 'Cellular', icon: 'mdi:signal-cellular-3' },
  { name: 'Battery', icon: 'mdi:battery-90' },
  { name: 'Wallpaper', icon: 'mdi:image' },
  { name: 'Keyboard', icon: 'mdi:keyboard' },
  { name: 'Brightness', icon: 'mdi:brightness-6' },
  { name: 'Do Not Disturb', icon: 'mdi:minus-circle' },
  { name: 'Airplane Mode', icon: 'mdi:airplane' },
  { name: 'VPN', icon: 'mdi:vpn' },
  { name: 'Hotspot', icon: 'mdi:wifi-star' },
  { name: 'Notifications', icon: 'mdi:bell' },
  { name: 'Focus', icon: 'mdi:circle-half-full' },
  { name: 'Location', icon: 'mdi:crosshairs-gps' },
  { name: 'Privacy', icon: 'mdi:shield-lock' },
  { name: 'Security', icon: 'mdi:shield' },
  { name: 'Storage', icon: 'mdi:harddisk' },
  { name: 'Display', icon: 'mdi:monitor' },
  { name: 'Sound', icon: 'mdi:speaker' },
  { name: 'Haptics', icon: 'mdi:vibrate' },
  { name: 'Accessibility', icon: 'mdi:human' },
  { name: 'SOS', icon: 'mdi:phone-alert' },
  { name: 'Emergency', icon: 'mdi:alarm-light' },
  { name: 'Screen Recording', icon: 'mdi:record-rec' },
  { name: 'Voice Control', icon: 'mdi:account-voice' },
  { name: 'Dictation', icon: 'mdi:microphone-outline' },
  { name: 'Siri', icon: 'mdi:microphone-message' },
  { name: 'Apple Pencil', icon: 'mdi:pencil' },
  { name: 'Level', icon: 'mdi:angle-acute' },
  { name: 'Decibel', icon: 'mdi:volume-high' },
  { name: 'Timer', icon: 'mdi:timer' },
  { name: 'Stopwatch', icon: 'mdi:timer-sand' },
  { name: 'Alarm', icon: 'mdi:alarm' },
  { name: 'World Clock', icon: 'mdi:clock-time-four' },
  { name: 'Bedtime', icon: 'mdi:bed' },
  { name: 'Sleep', icon: 'mdi:sleep' },
  { name: 'Sound Recognition', icon: 'mdi:waveform' },
  { name: 'Barcode Scanner', icon: 'mdi:barcode-scan' },
  { name: 'QR Code Scanner', icon: 'mdi:qrcode-scan' },
  { name: 'Fingerprint', icon: 'mdi:fingerprint' },
  { name: 'Face ID', icon: 'mdi:face-recognition' },
  { name: 'Apple Pay', icon: 'mdi:credit-card' },
  { name: 'iCloud', icon: 'mdi:cloud' },
  { name: 'iCloud Drive', icon: 'mdi:cloud-upload' },
  { name: 'Apple ID', icon: 'mdi:account-circle' },
  { name: 'Family Sharing', icon: 'mdi:account-group' },
  { name: 'AirPlay', icon: 'mdi:cast' },
  { name: 'Screen Mirroring', icon: 'mdi:cast-connected' },
  { name: 'AirPrint', icon: 'mdi:printer' },
  { name: 'Date & Time', icon: 'mdi:calendar-clock' },
  { name: 'Language', icon: 'mdi:translate' },
  { name: 'Update', icon: 'mdi:update' },
  { name: 'About', icon: 'mdi:information' },
  { name: 'Reset', icon: 'mdi:refresh' }
];

// ==================== 200 FAMOUS GAMES ====================
// نستخدم البحث الذكي (Iconify) لإيجاد أفضل أيقونة لكل اسم لعبة
const GAME_NAMES = [
  // Brands (Simple Icons) — 10
  'EA', 'Riot Games', 'Epic Games', 'Ubisoft', 'Roblox', 'Steam',
  'PlayStation', 'Xbox', 'Rockstar Games', 'Blizzard',
  // Top mobile games
  'Minecraft', 'PUBG', 'Among Us', 'Angry Birds', 'Clash of Clans',
  'Clash Royale', 'Brawl Stars', 'Free Fire', 'Genshin Impact',
  'Candy Crush', 'Pokemon GO', 'Fortnite', 'Call of Duty Mobile',
  'Need for Speed', 'Asphalt', 'Subway Surfers', 'Royal Match',
  'Coin Master', 'Homescapes', 'Gardenscapes', 'Fishdom', 'Toon Blast',
  'Chess', 'Solitaire', 'Sudoku', 'Tetris', 'Pac Man', 'Sonic',
  'Mario Kart', 'FIFA', 'eFootball', 'NBA 2K', 'Madden NFL',
  'Real Racing', 'Mortal Kombat', 'Tekken', 'Final Fantasy',
  'Hearthstone', 'Fall Guys', 'Golf Clash', 'Wordscapes', 'Brain Out',
  'Trivia Crack', 'Bingo Blitz', 'Bubble Shooter', 'Rise of Kingdoms',
  'State of Survival', 'Raid Shadow Legends', 'AFK Arena', 'Idle Heroes',
  'Hay Day', 'Boom Beach', 'Dragon City', 'Monster Legends',
  'Summoners War', 'Plants vs Zombies', 'Geometry Dash',
  'Stardew Valley', 'Terraria', 'Bloons TD', 'Slay the Spire',
  'Plague Inc', 'Monument Valley', 'Jetpack Joyride', 'Fruit Ninja',
  'Temple Run', 'Doodle Jump', 'Crossy Road', 'Smash Hit',
  'Hill Climb Racing', 'Bad Piggies', 'Cut the Rope',
  'Where is My Water', 'Tiny Wings', 'Brawlhalla', 'Smite',
  'Ludo King', '8 Ball Pool', 'Dragon Ball Legends',
  'Marvel Strike Force', 'Sim City', 'The Sims', 'Disney Emoji Blitz',
  'Mario Party', 'Animal Crossing', 'Splatoon',
  // More famous games
  'League of Legends', 'Dota 2', 'Counter Strike', 'Valorant',
  'Apex Legends', 'Warzone', 'Overwatch', 'Halo', 'Gears of War',
  'Doom', 'Wolfenstein', 'Quake', 'Unreal Tournament',
  'Final Fantasy VII', 'Kingdom Hearts', 'Persona', 'Dragon Quest',
  'Monster Hunter', 'Dark Souls', 'Elden Ring', 'Bloodborne',
  'Skyrim', 'The Witcher', 'Cyberpunk 2077', 'Grand Theft Auto',
  'Red Dead Redemption', 'Assassins Creed', 'Far Cry', 'Watch Dogs',
  'Rainbow Six', 'Ghost Recon', 'For Honor', 'The Division',
  'Battlefield', 'Star Wars Battlefront', 'Titanfall',
  'Mass Effect', 'Dragon Age', 'Anthem', 'Mirrors Edge',
  'Plants vs Zombies 2', 'Bejeweled', 'Zuma', 'Peggle',
  'Bookworm', 'Chuzzle', 'Diner Dash', 'Cooking Fever',
  'Cooking Mama', 'Overcooked', 'Stardew', 'Slime Rancher',
  'Hollow Knight', 'Celeste', 'Ori', 'Cuphead', 'Shovel Knight',
  'Undertale', 'Deltarune', 'FNAF', 'Bendy', 'Hello Neighbor',
  'Granny', 'Ice Scream', 'Poppy Playtime', 'Garten of Banban',
  'Toca Boca', 'Toca Life', 'Sago Mini', 'Pepi Wonder World',
  'Dr Driving', 'Traffic Rider', 'Bike Race', 'Hill Climb 2',
  'Temple Run 2', 'Subway Surfers 2', 'Sonic Dash', 'Crash Bandicoot',
  'Spyro', 'Ratchet Clank', 'Jak Daxter', 'Sly Cooper',
  'Rayman', 'Rayman Legends', 'Ori Blind Forest',
  'Civilization', 'Age of Empires', 'Total War', 'Command Conquer',
  'Starcraft', 'Warcraft', 'Age of Mythology', 'Rise of Nations',
  'Candy Crush Saga', 'Candy Crush Soda', 'Candy Crush Jelly',
  'Farm Heroes', 'Bubble Witch', 'Pet Rescue', 'Diamond Digger',
  'Word Cookies', 'Wordle', 'Scrabble GO', 'Words with Friends',
  'Trivia Crack 2', 'QuizUp', 'HQ Trivia', 'Jeopardy',
  'Bloons TD 6', 'Bloons Supermonkey', 'Kingdom Rush',
  'Clash Mini', 'Boom Arena', 'Brawlhalla Mobile',
  'Mobile Legends', 'Arena of Valor', 'Honor of Kings',
  'Wild Rift', 'Vainglory', 'Smite Blitz',
  'Zelda', 'Kirby', 'Metroid', 'Fire Emblem', 'Xenoblade',
  'Mario Party', 'Splatoon 3', 'Arms', 'Luigi Mansion',
  'Pokemon Unite', 'Pokemon Masters', 'Pokemon Cafe',
  'Mario Kart Tour', 'Dr Mario World', 'Fire Emblem Heroes',
  'Animal Crossing Pocket', 'Miitomo', 'Super Mario Run'
];

// ==================== UTILS ====================
const sleep = ms => new Promise(r => setTimeout(r, ms));

function superellipsePath(ctx, cx, cy, a, b, n = 5, steps = 280) {
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    const x = cx + a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const y = cy + b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function createFrostNoise() {
  const nc = createCanvas(256, 256);
  const nctx = nc.getContext('2d');
  const img = nctx.createImageData(256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random() > 0.5 ? 255 : 0;
    d[i] = d[i+1] = d[i+2] = v;
    d[i+3] = Math.floor(Math.random() * 7);
  }
  nctx.putImageData(img, 0, 0);
  return nc;
}
const noiseCanvas = createFrostNoise();

function sanitizeFilename(name) {
  let s = String(name || 'icon')
    .replace(/[:\\/*?"<>|]/g,'')
    .replace(/\s+/g,'_')
    .replace(/[^\w\-_.\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/g,'')
    .replace(/_+/g,'_')
    .replace(/^_+|_+$/g,'')
    .substring(0, 80);
  if (!s) s = 'icon';
  return s;
}

async function fileExists(p) { try { await fs.access(p); return true; } catch { return false; } }

// ==================== SIMPLE ICONS ====================
const simpleMap = new Map();
async function initSimpleIcons() {
  try {
    const mod = await import('simple-icons');
    let count = 0;
    for (const v of Object.values(mod)) {
      if (v && typeof v === 'object' && v.path && (v.slug || v.title)) {
        if (v.slug) simpleMap.set(v.slug.toLowerCase(), v.path);
        if (v.title) simpleMap.set(v.title.toLowerCase().replace(/[^a-z0-9]/g, ''), v.path);
        count++;
      }
    }
    console.log(`📚 Simple Icons: ${count}`);
  } catch (e) { console.log('⚠️ simple-icons:', e.message); }
}

// ==================== ICONIFY SEARCH ENGINE ====================
// يبحث في Iconify عن أيقونة تطابق الاسم
const searchCache = new Map();

async function iconifySearch(query, prefix = '') {
  const key = prefix + '::' + query;
  if (searchCache.has(key)) return searchCache.get(key);
  try {
    const params = new URLSearchParams({ query, limit: '10' });
    if (prefix) params.set('prefix', prefix);
    const url = `https://api.iconify.design/search?${params}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      searchCache.set(key, []);
      return [];
    }
    const data = await res.json();
    const icons = data.icons || [];
    searchCache.set(key, icons);
    return icons;
  } catch {
    searchCache.set(key, []);
    return [];
  }
}

async function fetchIconifySvg(iconId) {
  // iconId like "mdi:minecraft" or "game-icons:sword"
  try {
    const [prefix, name] = iconId.split(':');
    const url = `https://api.iconify.design/${prefix}/${name}.svg`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const svg = await res.text();
    return svg.includes('<svg') ? svg : null;
  } catch {
    return null;
  }
}

// البحث الذكي: يعطي أولوية لـ game-icons ثم mdi
async function findGameIcon(name, usedIcons) {
  const clean = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = clean.split(' ').filter(w => w.length >= 3);
  const queries = [clean, ...tokens.slice(0, 2)];

  // 1) Simple Icons أولاً (للماركات)
  const simpleKey = clean.replace(/[^a-z0-9]/g, '');
  if (simpleMap.has(simpleKey)) {
    return { source: 'simple', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(simpleKey)}"/></svg>`, iconId: 'simple:' + simpleKey };
  }

  // 2) game-icons collection (الأفضل للألعاب)
  for (const q of queries) {
    const icons = await iconifySearch(q, 'game-icons');
    for (const iconId of icons) {
      if (!usedIcons.has(iconId)) {
        const svg = await fetchIconifySvg(iconId);
        if (svg) {
          usedIcons.add(iconId);
          return { source: 'game-icons', svg, iconId };
        }
      }
    }
  }

  // 3) mdi collection
  for (const q of queries) {
    const icons = await iconifySearch(q, 'mdi');
    for (const iconId of icons) {
      if (!usedIcons.has(iconId)) {
        const svg = await fetchIconifySvg(iconId);
        if (svg) {
          usedIcons.add(iconId);
          return { source: 'mdi', svg, iconId };
        }
      }
    }
  }

  // 4) بحث عام (كل المجموعات)
  for (const q of queries) {
    const icons = await iconifySearch(q);
    for (const iconId of icons.slice(0, 5)) {
      if (!usedIcons.has(iconId)) {
        const svg = await fetchIconifySvg(iconId);
        if (svg) {
          usedIcons.add(iconId);
          return { source: 'iconify-generic', svg, iconId };
        }
      }
    }
  }

  return null;
}

// جلب أيقونة MDI محددة (للتطبيقات)
async function fetchSpecificIcon(iconSpec) {
  if (!iconSpec) return null;
  if (iconSpec.startsWith('simple:')) {
    const key = iconSpec.slice(7).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (simpleMap.has(key)) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(key)}"/></svg>`;
    }
    return null;
  }
  // mdi:xxx
  try {
    const [prefix, name] = iconSpec.split(':');
    const url = `https://api.iconify.design/${prefix}/${name}.svg`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const svg = await res.text();
      if (svg.includes('<svg')) return svg;
    }
  } catch {}
  return null;
}

// ==================== SVG → SILVER ====================
async function svgStringToSilver(svg) {
  try {
    const cleaned = svg
      .replace(/<rect[^>]*(width="100%"|width="24"|viewBox)[^>]*>/gi,'')
      .replace(/fill="(?!none)[^"]*"/g, 'fill="#ffffff"')
      .replace(/stroke="(?!none)[^"]*"/g, 'stroke="#ffffff"');
    const png = await sharp(Buffer.from(cleaned), { density: 300 })
      .resize(G, G, { fit:'contain', background:{r:0,g:0,b:0,alpha:0} })
      .png().toBuffer();
    const img = await loadImage(png);
    const c = createCanvas(G, G);
    c.getContext('2d').drawImage(img, 0, 0, G, G);

    const d = c.getContext('2d').getImageData(0, 0, G, G).data;
    const maskCanvas = createCanvas(G, G);
    const mctx = maskCanvas.getContext('2d');
    const mid = mctx.createImageData(G, G);
    for (let i = 0; i < G * G; i++) {
      const a = d[i * 4 + 3] / 255;
      const boost = a > 0.06 ? Math.min(1, a * 1.15) : 0;
      mid.data[i * 4] = 255;
      mid.data[i * 4 + 1] = 255;
      mid.data[i * 4 + 2] = 255;
      mid.data[i * 4 + 3] = Math.round(boost * 255);
    }
    mctx.putImageData(mid, 0, 0);

    const out = createCanvas(G, G);
    const octx = out.getContext('2d');
    octx.drawImage(maskCanvas, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    const grad = octx.createLinearGradient(0, 0, 0, G);
    grad.addColorStop(0.00, '#ffffff');
    grad.addColorStop(0.32, '#f9f9fd');
    grad.addColorStop(0.68, '#e6e5ee');
    grad.addColorStop(1.00, '#cac9d4');
    octx.fillStyle = grad;
    octx.fillRect(0, 0, G, G);

    octx.globalCompositeOperation = 'source-atop';
    const puff = octx.createLinearGradient(0, 0, 0, G);
    puff.addColorStop(0.00, 'rgba(255,255,255,0.72)');
    puff.addColorStop(0.28, 'rgba(255,255,255,0.12)');
    puff.addColorStop(0.68, 'rgba(0,0,0,0)');
    puff.addColorStop(1.00, 'rgba(20,16,28,0.10)');
    octx.fillStyle = puff;
    octx.fillRect(0, 0, G, G);

    return trimCanvasToContent(out);
  } catch (e) {
    return null;
  }
}

function trimCanvasToContent(canvas) {
  const W = canvas.width, H = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (d[(y * W + x) * 4 + 3] > 12) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return canvas;
  const pad = 4;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(W - 1, maxX + pad); maxY = Math.min(H - 1, maxY + pad);
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const out = createCanvas(w, h);
  out.getContext('2d').drawImage(canvas, minX, minY, w, h, 0, 0, w, h);
  return out;
}

// ==================== GLASS ENGINE (approved, unchanged) ====================
let BASE_GLASS = null;
function buildBaseGlass() {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const cx = S / 2, cy = S / 2, a = 460, b = 460, n = 5;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.20)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.fillStyle = 'rgba(255,255,255,0.001)'; ctx.fill();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a, b, n); ctx.clip();

  const body = ctx.createLinearGradient(cx, cy - b, cx, cy + b);
  body.addColorStop(0.00, 'rgba(235,233,244,0.22)');
  body.addColorStop(0.25, 'rgba(205,202,216,0.14)');
  body.addColorStop(0.55, 'rgba(175,172,188,0.09)');
  body.addColorStop(0.82, 'rgba(155,152,168,0.11)');
  body.addColorStop(1.00, 'rgba(225,223,236,0.18)');
  ctx.fillStyle = body; ctx.fillRect(0, 0, S, S);

  const topMist = ctx.createLinearGradient(cx, cy - b, cx, cy + b * 0.16);
  topMist.addColorStop(0.00, 'rgba(255,255,255,0.16)');
  topMist.addColorStop(0.36, 'rgba(255,255,255,0.04)');
  topMist.addColorStop(1.00, 'rgba(255,255,255,0)');
  ctx.fillStyle = topMist; ctx.fillRect(0, 0, S, S);

  const botShade = ctx.createLinearGradient(cx, cy + b * 0.50, cx, cy + b);
  botShade.addColorStop(0.00, 'rgba(20,16,28,0)');
  botShade.addColorStop(0.85, 'rgba(20,16,28,0.03)');
  botShade.addColorStop(1.00, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = botShade; ctx.fillRect(0, cy + b * 0.50, S, b * 0.50);

  ctx.save();
  ctx.globalAlpha = 0.45;
  for (let x = 0; x < S; x += 256) for (let y = 0; y < S; y += 256) ctx.drawImage(noiseCanvas, x, y);
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a - 14, b - 14, n);
  const groove = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  groove.addColorStop(0.00, 'rgba(0,0,0,0.03)');
  groove.addColorStop(0.45, 'rgba(0,0,0,0.10)');
  groove.addColorStop(1.00, 'rgba(0,0,0,0.18)');
  ctx.strokeStyle = groove; ctx.lineWidth = 8; ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a - 20, b - 20, n);
  const innerLight = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  innerLight.addColorStop(0.00, 'rgba(255,255,255,0.64)');
  innerLight.addColorStop(0.32, 'rgba(255,255,255,0.16)');
  innerLight.addColorStop(0.65, 'rgba(255,255,255,0.04)');
  innerLight.addColorStop(1.00, 'rgba(255,255,255,0.18)');
  ctx.strokeStyle = innerLight; ctx.lineWidth = 4; ctx.stroke();
  ctx.restore();
  ctx.restore();

  superellipsePath(ctx, cx, cy, a - 2, b - 2, n);
  const outerRim = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  outerRim.addColorStop(0.00, 'rgba(255,255,255,0.86)');
  outerRim.addColorStop(0.30, 'rgba(248,246,255,0.42)');
  outerRim.addColorStop(0.65, 'rgba(225,223,235,0.22)');
  outerRim.addColorStop(1.00, 'rgba(255,255,255,0.50)');
  ctx.strokeStyle = outerRim; ctx.lineWidth = 3.5; ctx.stroke();

  return canvas;
}

function renderGlassify(logoCanvas) {
  if (!BASE_GLASS) BASE_GLASS = buildBaseGlass();
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(BASE_GLASS, 0, 0);

  if (logoCanvas) {
    const aspect = logoCanvas.width / logoCanvas.height;
    let maxW, maxH;
    if (aspect >= 2.2)       { maxW = S * 0.70; maxH = S * 0.46; }
    else if (aspect >= 1.45) { maxW = S * 0.64; maxH = S * 0.50; }
    else if (aspect <= 0.72) { maxW = S * 0.46; maxH = S * 0.60; }
    else                     { maxW = S * 0.54; maxH = S * 0.54; }

    let scale = Math.min(maxW / logoCanvas.width, maxH / logoCanvas.height);
    const maxDim = Math.max(logoCanvas.width, logoCanvas.height) * scale;
    if (maxDim < S * 0.42) scale *= (S * 0.44) / maxDim;

    const gw = Math.round(logoCanvas.width * scale);
    const gh = Math.round(logoCanvas.height * scale);
    const gx = Math.round((S - gw) / 2);
    const gy = Math.round((S - gh) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.36)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 7;
    ctx.drawImage(logoCanvas, gx, gy, gw, gh);
    ctx.restore();

    if (aspect > 1.55) {
      const d = Math.max(1, Math.round(S * 0.0018));
      const offsets = [[-d,0],[d,0],[0,-d],[0,d],[-d,-d],[d,d],[-d,d],[d,-d]];
      for (const [ox, oy] of offsets) ctx.drawImage(logoCanvas, gx + ox, gy + oy, gw, gh);
    }
    ctx.drawImage(logoCanvas, gx, gy, gw, gh);
  }

  if (OUT_SIZE === S) return canvas;
  const out = createCanvas(OUT_SIZE, OUT_SIZE);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  return out;
}

// ==================== FILE NAMES ====================
const usedNamesByFolder = {};
function uniqueFileName(folder, appName) {
  if (!usedNamesByFolder[folder]) usedNamesByFolder[folder] = new Set();
  const base = sanitizeFilename(appName);
  if (!usedNamesByFolder[folder].has(base.toLowerCase())) {
    usedNamesByFolder[folder].add(base.toLowerCase());
    return base;
  }
  let i = 2;
  while (true) {
    const candidate = `${base}_${i}`;
    if (!usedNamesByFolder[folder].has(candidate.toLowerCase())) {
      usedNamesByFolder[folder].add(candidate.toLowerCase());
      return candidate;
    }
    i++;
  }
}

// ==================== PROCESS SYSTEM APPS ====================
async function processSystemApps(manifest) {
  await fs.mkdir(path.join(OUT_DIR, FOLDER_SYS), { recursive: true });
  let done = 0, failed = 0;

  for (const item of SYSTEM_APPS) {
    if (done >= SYS_TARGET) break;
    const svg = await fetchSpecificIcon(item.icon);
    if (!svg) {
      console.log(`  ✖ ${item.name}: ${item.icon} not found`);
      failed++;
      continue;
    }
    const logo = await svgStringToSilver(svg);
    if (!logo) { failed++; continue; }

    const fileName = uniqueFileName(FOLDER_SYS, item.name);
    const outPath = path.join(OUT_DIR, FOLDER_SYS, `${fileName}.${FORMAT}`);

    const finalCanvas = renderGlassify(logo);
    const buf = FORMAT === 'png'
      ? finalCanvas.toBuffer('image/png')
      : finalCanvas.toBuffer('image/webp', QUALITY);
    await fs.writeFile(outPath, buf);

    manifest.push({ name: item.name, file: `${FOLDER_SYS}/${fileName}.${FORMAT}`, icon: item.icon });
    done++;
    if (done % 10 === 0) console.log(`  ✓ [system] ${done}/${SYS_TARGET} — ${item.name}`);
    await sleep(60);
  }
  console.log(`✅ [system]: ${done}/${SYS_TARGET} (failed: ${failed})`);
  return done;
}

// ==================== PROCESS GAMES (SEARCH ENGINE) ====================
async function processGames(manifest) {
  await fs.mkdir(path.join(OUT_DIR, FOLDER_GAME), { recursive: true });
  const usedIcons = new Set();
  let done = 0, failed = 0;

  for (const name of GAME_NAMES) {
    if (done >= GAME_TARGET) break;

    console.log(`🔍 [game] searching "${name}"...`);
    const found = await findGameIcon(name, usedIcons);
    if (!found) {
      console.log(`  ✖ ${name}: no icon found`);
      failed++;
      continue;
    }

    const logo = await svgStringToSilver(found.svg);
    if (!logo) {
      console.log(`  ✖ ${name}: svg conversion failed`);
      failed++;
      continue;
    }

    const fileName = uniqueFileName(FOLDER_GAME, name);
    const outPath = path.join(OUT_DIR, FOLDER_GAME, `${fileName}.${FORMAT}`);

    const finalCanvas = renderGlassify(logo);
    const buf = FORMAT === 'png'
      ? finalCanvas.toBuffer('image/png')
      : finalCanvas.toBuffer('image/webp', QUALITY);
    await fs.writeFile(outPath, buf);

    manifest.push({
      name,
      file: `${FOLDER_GAME}/${fileName}.${FORMAT}`,
      icon: found.iconId,
      source: found.source
    });
    done++;
    console.log(`  ✓ [game ${done}/${GAME_TARGET}] ${name} → ${found.iconId} (${found.source})`);
    await sleep(120);
  }

  console.log(`✅ [games]: ${done}/${GAME_TARGET} (failed: ${failed})`);
  return done;
}

// ==================== OFFICIAL BRAND LOGO RESOLVER ====================
// Prefer recognizable official brand marks over colorful store artwork.
// The approved glass renderer below remains untouched.
const BRAND_ALIASES = {
  'free fire': ['garena', 'freefire'],
  'garena free fire': ['garena', 'freefire'],
  'call of duty mobile': ['callofduty', 'call-of-duty'],
  'cod mobile': ['callofduty', 'call-of-duty'],
  'minecraft': ['minecraft'],
  'pubg mobile': ['pubg'],
  'pubg': ['pubg'],
  'among us': ['innersloth', 'amongus'],
  'genshin impact': ['genshinimpact', 'hoyoverse'],
  'clash of clans': ['supercell'],
  'clash royale': ['supercell'],
  'brawl stars': ['supercell'],
  'instagram': ['instagram'],
  'facebook': ['facebook'],
  'whatsapp': ['whatsapp'],
  'tiktok': ['tiktok'],
  'snapchat': ['snapchat'],
  'youtube': ['youtube'],
  'telegram': ['telegram'],
  'spotify': ['spotify'],
  'netflix': ['netflix'],
  'discord': ['discord'],
  'reddit': ['reddit'],
  'roblox': ['roblox'],
  'steam': ['steam'],
  'x': ['x'],
  'twitter': ['x', 'twitter']
};

function brandKey(value) {
  return String(value || '').toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
}

async function findOfficialBrandSvg(name) {
  const key = brandKey(name);
  const aliasEntry = Object.entries(BRAND_ALIASES).find(([label]) => key.includes(brandKey(label)) || brandKey(label).includes(key));
  const aliases = aliasEntry ? aliasEntry[1] : [key];
  // 1) Exact Simple Icons paths bundled in the project dependency.
  for (const alias of aliases) {
    const pathData = simpleMap.get(brandKey(alias));
    if (pathData) {
      return {
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="' + pathData + '"/></svg>',
        source: 'simple-icons',
        logoId: alias
      };
    }
  }

  // 2) Search only brand/logo collections; never accept generic pictograms.
  const queries = [...new Set([String(name || ''), ...aliases])];
  for (const prefix of ['simple-icons', 'logos']) {
    for (const query of queries) {
      const matches = await iconifySearch(query, prefix);
      const exactMatches = matches.filter(id => {
        const slug = brandKey(id.split(':').slice(1).join(':'));
        return aliases.some(alias => slug === brandKey(alias)) || slug === key;
      });
      for (const iconId of exactMatches) {
        const svg = await fetchIconifySvg(iconId);
        if (svg && /<svg[\s>]/i.test(svg) && /<path|<polygon|<circle|<rect/i.test(svg)) {
          return { svg, source: 'iconify-' + prefix, logoId: iconId };
        }
      }
    }
  }
  return null;
}

const webSearchCache = new Map();
const WEB_SEARCH_CACHE_FILE = 'search-cache.json';
async function loadWebSearchCache() {
  try {
    const parsed = JSON.parse(await fs.readFile(WEB_SEARCH_CACHE_FILE, 'utf8'));
    for (const [key, value] of Object.entries(parsed)) if (Array.isArray(value)) webSearchCache.set(key, value);
    console.log('Loaded ' + webSearchCache.size + ' cached logo searches');
  } catch {}
}
async function saveWebSearchCache() {
  try { await fs.writeFile(WEB_SEARCH_CACHE_FILE, JSON.stringify(Object.fromEntries(webSearchCache), null, 2)); }
  catch (error) { console.warn('Could not save search cache: ' + error.message); }
}
async function searchGoogleLogoImages(name) {
  const cacheKey = brandKey(name);
  if (webSearchCache.has(cacheKey)) return webSearchCache.get(cacheKey);
  const aliases = BRAND_ALIASES[String(name || '').toLowerCase()] || [];
  const subject = [name, ...aliases].filter(Boolean).join(' ');
  const q = '"' + subject + '" official logo OR brand mark PNG transparent OR isolated';
  const tasks = [];

  // Google Images via SerpAPI; Pinterest is queried as a distinct source.
  const apiKey = process.env.SERPAPI_KEY;
  if (apiKey) {
    for (const query of [q + ' OR site:pinterest.com "' + subject + '" logo png']) {
      tasks.push((async () => {
        const url = new URL('https://serpapi.com/search.json');
        url.search = new URLSearchParams({ engine:'google_images', q:query, api_key:apiKey, ijn:'0', safe:'active' }).toString();
        const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
        if (!response.ok) throw new Error('Google Images HTTP ' + response.status);
        const data = await response.json();
        return (data.images_results || []).map(row => ({
          imageUrl:row.original || row.thumbnail, title:row.title || '',
          source:row.source || 'Google Images', link:row.link || '', query,
          provider: /pinterest/i.test((row.source || '') + ' ' + (row.link || '')) ? 'Pinterest via Google' : 'Google Images'
        }));
      })());
    }
  } else {
    console.warn('SERPAPI_KEY missing: Google/Pinterest search unavailable');
  }

  // DuckDuckGo Images provides a second independent image index.
  tasks.push((async () => {
    const searchUrl = 'https://duckduckgo.com/?' + new URLSearchParams({ q:subject + ' official logo', iax:'images', ia:'images' });
    const page = await fetch(searchUrl, { signal: AbortSignal.timeout(7000), headers:{'user-agent':'Mozilla/5.0'} });
    if (!page.ok) throw new Error('DuckDuckGo page HTTP ' + page.status);
    const html = await page.text();
    const match = html.match(/vqd=['"]?([0-9-]+)['"]?/i) || html.match(/vqd=([0-9-]+)/i);
    if (!match) return [];
    const api = 'https://duckduckgo.com/i.js?' + new URLSearchParams({ l:'us-en', o:'json', q:subject + ' official logo', vqd:match[1], f:',,,,,', p:'1' });
    const response = await fetch(api, { signal: AbortSignal.timeout(7000), headers:{'user-agent':'Mozilla/5.0','referer':'https://duckduckgo.com/'} });
    if (!response.ok) throw new Error('DuckDuckGo images HTTP ' + response.status);
    const data = await response.json();
    return (data.results || []).map(row => ({
      imageUrl:row.image || row.thumbnail, title:row.title || '',
      source:row.source || row.url || 'DuckDuckGo Images', link:row.url || '',
      query:subject, provider:'DuckDuckGo Images'
    }));
  })());

  const settled = await Promise.allSettled(tasks);
  const candidates = [];
  for (const result of settled) {
    if (result.status === 'fulfilled') candidates.push(...result.value);
    else console.warn('Image provider skipped: ' + result.reason?.message);
  }
  const unique = [...new Map(candidates.filter(x => x.imageUrl && (x.imageUrl.startsWith('http://') || x.imageUrl.startsWith('https://'))).map(x => [x.imageUrl, x])).values()].slice(0, 36);
  webSearchCache.set(cacheKey, unique);
  await saveWebSearchCache();
  return unique;
}
async function scoreLogoCandidate(candidate) {
  try {
    const response = await fetch(candidate.imageUrl, { signal: AbortSignal.timeout(18000) });
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 10 * 1024 * 1024) return null;
    const meta = await sharp(bytes, { failOn: 'none' }).metadata();
    if (!meta.width || !meta.height || meta.width < 180 || meta.height < 100) return null;
    const ratio = meta.width / meta.height;
    if (ratio < 0.42 || ratio > 2.8) return null;
    const { data, info } = await sharp(bytes, { failOn: 'none' })
      .resize(112, 112, { fit: 'contain', background: { r: 119, g: 119, b: 119, alpha: 0 } })
      .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const w=info.width,h=info.height;
    const border=[], colors=new Map();
    let transparent=0, total=0, saturation=0;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const i=(y*w+x)*4, r=data[i],g=data[i+1],b=data[i+2];
      total++;
      if(data[i+3]<245) transparent++;
      const max=Math.max(r,g,b), min=Math.min(r,g,b);
      saturation += max ? (max-min)/max : 0;
      const key=[r>>5,g>>5,b>>5].join(',');
      colors.set(key,(colors.get(key)||0)+1);
      if(x<6||y<6||x>=w-6||y>=h-6) border.push([r,g,b]);
    }
    const bins=new Map();
    for(const [r,g,b] of border) {
      const k=[r>>5,g>>5,b>>5].join(',');
      bins.set(k,(bins.get(k)||0)+1);
    }
    const dominant=[...bins.values()].sort((a,b)=>b-a)[0]||0;
    const borderUniform=dominant/Math.max(1,border.length);
    const sortedColors=[...colors.values()].sort((a,b)=>b-a);
    const dominantShare=(sortedColors[0]||0)/total;
    const secondShare=(sortedColors[1]||0)/total;
    const alphaShare=transparent/total;
    const avgSat=saturation/total;
    const majorColors=sortedColors.filter(v=>v>total*0.015).length;
    const twoToneFit=majorColors<=3?1:(majorColors<=5?0.55:0);
    const title=(candidate.title+' '+candidate.source).toLowerCase();
    const badWords=/wallpaper|mockup|banner|poster|shirt|phone case|gameplay|screenshot|collage|fan art/.test(title);
    const goodWords=/official|logo|brand|emblem|wordmark|symbol/.test(title);
    // Favor a flat, contrasting background and a simple 1–3-color mark.
    const simplePalette=Math.min(1,(dominantShare+secondShare)*1.7);
    const score =
      borderUniform*0.38 +
      (1-Math.min(1,Math.abs(dominantShare-0.62)))*0.12 +
      simplePalette*0.14 +
      twoToneFit*0.12 +
      Math.min(1,avgSat*1.8)*0.10 +
      Math.min(1,alphaShare*2)*0.12 +
      (goodWords?0.10:0) -
      (badWords?0.45:0);
    return { ...candidate, bytes, score, hasAlpha:Boolean(meta.hasAlpha),
      width:meta.width,height:meta.height,borderUniform,alphaShare,avgSat };
  } catch { return null; }
}

async function removeFlatBackgroundToSilver(bytes) {
  try {
    const { data, info } = await sharp(bytes, { failOn: 'none' })
      .resize(360, 360, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const w=info.width,h=info.height,count=w*h;
    const visited=new Uint8Array(count),queue=new Int32Array(count);
    let head=0,tail=0;
    const idx=(x,y)=>y*w+x;
    const border=[];
    for(let x=0;x<w;x++){border.push(idx(x,0),idx(x,h-1));}
    for(let y=0;y<h;y++){border.push(idx(0,y),idx(w-1,y));}
    const bins=new Map();
    for(const i of border) {
      const p=i*4;
      if(data[p+3]<16) continue;
      const key=[data[p]>>4,data[p+1]>>4,data[p+2]>>4].join(',');
      bins.set(key,(bins.get(key)||0)+1);
    }
    const dominant=[...bins.entries()].sort((a,b)=>b[1]-a[1])[0];
    if(!dominant) return null;
    const [br,bg,bb]=dominant[0].split(',').map(v=>Number(v)*16+8);
    const uniform=dominant[1]/Math.max(1,border.length);
    if(uniform<0.48) return null; // Busy/gradient backgrounds are rejected, not guessed.
    const push=i=>{if(i>=0&&i<count&&!visited[i]){visited[i]=1;queue[tail++]=i;}};
    for(const i of border) {
      const p=i*4;
      if(data[p+3]<16) push(i);
      else {
        const d=(data[p]-br)**2+(data[p+1]-bg)**2+(data[p+2]-bb)**2;
        if(d<72*72) push(i);
      }
    }
    const similar=(a,b)=>{
      const p=a*4,q=b*4;
      if(data[q+3]<16)return true;
      const d=(data[p]-data[q])**2+(data[p+1]-data[q+1])**2+(data[p+2]-data[q+2])**2;
      return d<64*64;
    };
    while(head<tail){
      const i=queue[head++],x=i%w,y=(i/w)|0;
      if(x>0&&!visited[i-1]&&similar(i,i-1))push(i-1);
      if(x+1<w&&!visited[i+1]&&similar(i,i+1))push(i+1);
      if(y>0&&!visited[i-w]&&similar(i,i-w))push(i-w);
      if(y+1<h&&!visited[i+w]&&similar(i,i+w))push(i+w);
    }
    const kept=count-tail;
    if(kept<count*0.025||kept>count*0.82)return null;
    const rgba=Buffer.alloc(count*4);
    for(let i=0;i<count;i++){
      const p=i*4;
      rgba[p]=255;rgba[p+1]=255;rgba[p+2]=255;
      rgba[p+3]=visited[i]?0:data[p+3];
    }
    const png=await sharp(rgba,{raw:{width:w,height:h,channels:4}})
      .resize(G,G,{fit:'contain'}).png().toBuffer();
    const img=await loadImage(png),canvas=createCanvas(G,G);
    canvas.getContext('2d').drawImage(img,0,0,G,G);
    return trimCanvasToContent(canvas);
  } catch { return null; }
}

async function findBestWebLogo(name) {
  const candidates=await searchGoogleLogoImages(name);
  const scored=(await Promise.all(candidates.slice(0,36).map(scoreLogoCandidate))).filter(Boolean)
    .sort((a,b)=>b.score-a.score);
  console.log('  🧪 ' + name + ': ' + candidates.length + ' candidates, ' + scored.length + ' usable');
  const attempts=await Promise.all(scored.slice(0,8).map(async candidate => {
    const logo=await removeFlatBackgroundToSilver(candidate.bytes);
    return logo ? { logo, candidate } : null;
  }));
  const best=attempts.filter(Boolean).sort((a,b)=>b.candidate.score-a.candidate.score)[0];
  if (!best) return null;
  const candidate=best.candidate;
  console.log('  🏆 selected "' + candidate.title + '" from ' + candidate.provider + ' score=' + candidate.score.toFixed(3));
  return { logo:best.logo, source:candidate.provider || candidate.source || 'Image search',
    imageUrl:candidate.imageUrl,title:candidate.title,score:candidate.score };
}
async function storeArtworkToSilver(imageUrl) {
  if (!imageUrl) return null;
  try {
    const response = await fetch(imageUrl, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) return null;
    const input = Buffer.from(await response.arrayBuffer());
    const { data, info } = await sharp(input).resize(256, 256, { fit: 'cover' })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const w = info.width, h = info.height, count = w * h;
    const visited = new Uint8Array(count);
    const queue = new Int32Array(count);
    let head = 0, tail = 0;
    const push = i => { if (!visited[i]) { visited[i] = 1; queue[tail++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    const near = (a, b) => {
      const p = a * 3, q = b * 3;
      const dr = data[p] - data[q], dg = data[p + 1] - data[q + 1], db = data[p + 2] - data[q + 2];
      return dr * dr + dg * dg + db * db <= 42 * 42;
    };
    while (head < tail) {
      const i = queue[head++], x = i % w, y = (i / w) | 0;
      if (x > 0 && !visited[i - 1] && near(i, i - 1)) push(i - 1);
      if (x + 1 < w && !visited[i + 1] && near(i, i + 1)) push(i + 1);
      if (y > 0 && !visited[i - w] && near(i, i - w)) push(i - w);
      if (y + 1 < h && !visited[i + w] && near(i, i + w)) push(i + w);
    }
    const kept = count - tail;
    const alpha = Buffer.alloc(count);
    // If background segmentation would erase nearly everything, retain the
    // original icon silhouette rather than producing an empty/invalid file.
    for (let i = 0; i < count; i++) alpha[i] = (kept < count * 0.025 || tail < count * 0.025 || !visited[i]) ? 255 : 0;
    const rgba = Buffer.alloc(count * 4);
    for (let i = 0; i < count; i++) {
      rgba[i * 4] = 255; rgba[i * 4 + 1] = 255; rgba[i * 4 + 2] = 255;
      rgba[i * 4 + 3] = alpha[i];
    }
    const png = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
      .resize(G, G, { fit: 'contain' }).png().toBuffer();
    const img = await loadImage(png);
    const canvas = createCanvas(G, G);
    canvas.getContext('2d').drawImage(img, 0, 0, G, G);
    return trimCanvasToContent(canvas);
  } catch (error) {
    console.warn('  store artwork fallback failed: ' + error.message);
    return null;
  }
}

function storeNameKey(value) {
  let key = String(value || '').toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/®|™|©/g, '')
    .replace(/[^a-z0-9]+/g, '');
  const aliases = {
    telegrammessenger:'telegram',
    discordtalkplayhangout:'discord',
    twitter:'x',
    spotifymusicandpodcasts:'spotify',
    tiktokvideosshoplive:'tiktok'
  };
  return aliases[key] || key;
}

async function processStoreCatalog(manifest, records) {
  const targets = { 'android/apps':50, 'android/games':50, 'ios/apps':50, 'ios/games':50 };
  const counts = Object.fromEntries(Object.keys(targets).map(key => [key, 0]));
  const reservedNames = new Set();
  const inFlight = Object.fromEntries(Object.keys(targets).map(key => [key, 0]));
  const queue = [];

  // Reserve unique app names before parallel work to avoid cross-platform duplicates.
  for (const item of records) {
    const group = item.platform + '/' + item.kind;
    if (!(group in targets)) continue;
    const key = storeNameKey(item.name);
    if (!key || reservedNames.has(key)) continue;
    reservedNames.add(key);
    queue.push(item);
  }

  let cursor = 0, done = 0, failed = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= queue.length) return;
      const item = queue[index];
      const group = item.platform + '/' + item.kind;
      if (counts[group] + inFlight[group] >= targets[group]) continue;
      inFlight[group]++;
      const folder = path.join(item.platform, item.kind);
      const outFolder = path.join(OUT_DIR, folder);
      try {
        await fs.mkdir(outFolder, { recursive:true });
        let found = await findOfficialBrandSvg(item.name);
        let logo = found ? await svgStringToSilver(found.svg) : null;
        let logoSource = found?.source || null;
        let logoId = found?.logoId || null;
        if (!logo) {
          const webLogo = await findBestWebLogo(item.name);
          if (webLogo) {
            logo = webLogo.logo;
            logoSource = webLogo.source;
            logoId = webLogo.imageUrl;
          }
        }
        if (!logo) {
          failed++;
          console.warn('  ✖ [' + group + '] ' + item.name + ': no clean logo');
          continue;
        }
        const fileName = uniqueFileName(folder, item.name);
        const outPath = path.join(outFolder, fileName + '.' + FORMAT);
        const finalCanvas = renderGlassify(logo);
        const output = FORMAT === 'png' ? finalCanvas.toBuffer('image/png') : finalCanvas.toBuffer('image/webp', QUALITY);
        await fs.writeFile(outPath, output);
        manifest.push({
          platform:item.platform, kind:item.kind, name:item.name, id:item.id,
          source:item.source, logoSource, logoId, storeUrl:item.storeUrl,
          iconUrl:item.imageUrl, file:folder + '/' + fileName + '.' + FORMAT
        });
        counts[group]++;
        done++;
        console.log('  ✓ [' + group + '] ' + counts[group] + '/' + targets[group] + ' — ' + item.name);
      } catch (error) {
        failed++;
        console.warn('  ✖ [' + group + '] ' + item.name + ': ' + error.message);
      } finally {
        inFlight[group]--;
      }
    }
  }

  // Eight concurrent logo pipelines; image providers have strict per-request timeouts.
  await Promise.all(Array.from({length:8}, () => worker()));
  console.log('Icons rendered: ' + done + ' (failed: ' + failed + ')');
  for (const [key,target] of Object.entries(targets)) console.log('GROUP CHECK ' + key + ': ' + counts[key] + '/' + target);
  return done;
}
// ==================== PREVIEW ====================
async function makePreview(manifestSubset, outFile) {
  if (!manifestSubset.length) return;
  const sample = manifestSubset.slice(0, 200);
  const cols = 10, cell = 140;
  const rows = Math.ceil(sample.length / cols);
  const canvas = createCanvas(cols * cell, rows * cell);
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0, '#1a0b3d');
  bg.addColorStop(0.5, '#132b6b');
  bg.addColorStop(1, '#071133');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const glow = ctx.createRadialGradient(canvas.width * 0.3, canvas.height * 0.7, 10,
    canvas.width * 0.3, canvas.height * 0.7, canvas.width * 0.7);
  glow.addColorStop(0, 'rgba(56,139,253,0.55)');
  glow.addColorStop(1, 'rgba(56,139,253,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < sample.length; i++) {
    try {
      const img = await loadImage(path.join(OUT_DIR, sample[i].file));
      ctx.drawImage(img, (i % cols) * cell + 10, Math.floor(i / cols) * cell + 10, cell - 20, cell - 20);
    } catch {}
  }
  await fs.writeFile(outFile, canvas.toBuffer('image/jpeg', 88));
  console.log(`✅ ${outFile}`);
}

// ==================== ZIP ====================
async function makeZip() {
  const hasManifest = await fileExists('manifest.json');
  await new Promise((resolve, reject) => {
    const output = createWriteStream('glassora_200_store_icons.zip');
    const archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(OUT_DIR, false);
    if (hasManifest) archive.file('manifest.json', { name: 'manifest.json' });
    archive.finalize();
  });
  const st = await fs.stat('glassora_200_store_icons.zip');
  console.log(`✅ ZIP ready: ${(st.size / 1024 / 1024).toFixed(1)} MB`);
}

// ==================== MAIN ====================
async function main() {
  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });
  console.log('GLASSORA — 200 store icons (Android + iOS)');
  await initSimpleIcons();
  await loadWebSearchCache();
  const records = await collectStoreCatalog();
  const manifest = [];
  await processStoreCatalog(manifest, records);
  const groups = {
    android_apps: manifest.filter(x => x.platform === 'android' && x.kind === 'apps').length,
    android_games: manifest.filter(x => x.platform === 'android' && x.kind === 'games').length,
    ios_apps: manifest.filter(x => x.platform === 'ios' && x.kind === 'apps').length,
    ios_games: manifest.filter(x => x.platform === 'ios' && x.kind === 'games').length
  };
  const targets = { android_apps:50, android_games:50, ios_apps:50, ios_games:50 };
  const complete = Object.entries(targets).every(([key, target]) => groups[key] === target);
  await fs.writeFile('manifest.json', JSON.stringify({
    generatedAt:new Date().toISOString(),
    engine:'GLASSORA official brand logo search + silver extraction; existing glass renderer unchanged',
    targets, counts:{ ...groups, total:manifest.length }, complete, items:manifest
  }, null, 2));
  await makePreview(manifest.filter(x => x.platform === 'android'), 'preview_android.jpg');
  await makePreview(manifest.filter(x => x.platform === 'ios'), 'preview_ios.jpg');
  await makeZip();
  console.log((complete ? 'FINAL COMPLETE: ' : 'FINAL PARTIAL (artifacts saved): ') + JSON.stringify(groups) + ' total=' + manifest.length + '/200');
}

main().catch(e => { console.error(e); process.exit(1); });
