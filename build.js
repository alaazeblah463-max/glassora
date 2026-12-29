
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

// ==================== CONFIG ====================
const SYS_TARGET  = parseInt(process.env.SYS_TARGET || '100', 10);
const GAME_TARGET = parseInt(process.env.GAME_TARGET || '100', 10);
const OUT_SIZE    = parseInt(process.env.OUT_SIZE || '1024', 10);
const FORMAT      = (process.env.FORMAT || 'png').toLowerCase();
const QUALITY     = parseInt(process.env.QUALITY || '90', 10);

const OUT_DIR     = 'output';
const S           = 1024;
const G           = 768;
const FOLDER_SYS  = 'system_apps';
const FOLDER_GAME = 'ios_games';

// ==================== 100 SYSTEM APPS ====================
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

// ==================== 100 GAMES ====================
const GAMES = [
  { name: 'EA', icon: 'simple:ea' },
  { name: 'Riot Games', icon: 'simple:riotgames' },
  { name: 'Epic Games', icon: 'simple:epicgames' },
  { name: 'Ubisoft', icon: 'simple:ubisoft' },
  { name: 'Roblox', icon: 'simple:roblox' },
  { name: 'Steam', icon: 'simple:steam' },
  { name: 'PlayStation', icon: 'simple:playstation' },
  { name: 'Xbox', icon: 'simple:xbox' },
  { name: 'Rockstar Games', icon: 'simple:rockstargames' },
  { name: 'Blizzard', icon: 'simple:blizzard' },

  { name: 'Minecraft', icon: 'mdi:cube-outline' },
  { name: 'PUBG', icon: 'mdi:crosshairs' },
  { name: 'Among Us', icon: 'mdi:alien' },
  { name: 'Angry Birds', icon: 'mdi:bird' },
  { name: 'Clash of Clans', icon: 'mdi:castle' },
  { name: 'Clash Royale', icon: 'mdi:crown' },
  { name: 'Brawl Stars', icon: 'mdi:star-four-points' },
  { name: 'Free Fire', icon: 'mdi:fire' },
  { name: 'Genshin Impact', icon: 'mdi:dragon' },
  { name: 'Candy Crush', icon: 'mdi:candy' },
  { name: 'Pokémon GO', icon: 'mdi:circle-multiple' },
  { name: 'Fortnite', icon: 'mdi:sword-cross' },
  { name: 'Call of Duty', icon: 'mdi:skull' },
  { name: 'Need for Speed', icon: 'mdi:car-sports' },
  { name: 'Asphalt', icon: 'mdi:racing-helmet' },
  { name: 'Subway Surfers', icon: 'mdi:run-fast' },
  { name: 'Royal Match', icon: 'mdi:diamond-stone' },
  { name: 'Coin Master', icon: 'mdi:coins' },
  { name: 'Homescapes', icon: 'mdi:home' },
  { name: 'Gardenscapes', icon: 'mdi:flower' },
  { name: 'Fishdom', icon: 'mdi:fish' },
  { name: 'Toon Blast', icon: 'mdi:bomb' },
  { name: 'Chess', icon: 'mdi:chess-king' },
  { name: 'Solitaire', icon: 'mdi:cards-playing' },
  { name: 'Sudoku', icon: 'mdi:grid' },
  { name: 'Tetris', icon: 'mdi:cube-scan' },
  { name: 'Pac-Man', icon: 'mdi:pac-man' },
  { name: 'Sonic', icon: 'mdi:run' },
  { name: 'Mario Kart', icon: 'mdi:go-kart' },
  { name: 'FIFA', icon: 'mdi:soccer' },
  { name: 'eFootball', icon: 'mdi:soccer-field' },
  { name: 'NBA 2K', icon: 'mdi:basketball' },
  { name: 'Madden NFL', icon: 'mdi:football' },
  { name: 'Real Racing', icon: 'mdi:steering' },
  { name: 'Mortal Kombat', icon: 'mdi:sword' },
  { name: 'Tekken', icon: 'mdi:knife' },
  { name: 'Final Fantasy', icon: 'mdi:crystal-ball' },
  { name: 'Hearthstone', icon: 'mdi:cards' },
  { name: 'Fall Guys', icon: 'mdi:account-group' },
  { name: 'Golf Clash', icon: 'mdi:golf' },
  { name: 'Wordscapes', icon: 'mdi:alpha-w-box' },
  { name: 'Brain Out', icon: 'mdi:brain' },
  { name: 'Trivia Crack', icon: 'mdi:head-question' },
  { name: 'Bingo Blitz', icon: 'mdi:dice-5' },
  { name: 'Bubble Shooter', icon: 'mdi:circle-multiple-outline' },
  { name: 'Rise of Kingdoms', icon: 'mdi:chess-rook' },
  { name: 'State of Survival', icon: 'mdi:zombie' },
  { name: 'Raid Shadow Legends', icon: 'mdi:shield-sword' },
  { name: 'AFK Arena', icon: 'mdi:shield-star' },
  { name: 'Idle Heroes', icon: 'mdi:shield' },
  { name: 'Hay Day', icon: 'mdi:barn' },
  { name: 'Boom Beach', icon: 'mdi:land-mines' },
  { name: 'Dragon City', icon: 'mdi:fire-circle' },
  { name: 'Monster Legends', icon: 'mdi:unicorn' },
  { name: 'Summoners War', icon: 'mdi:magic-staff' },
  { name: 'Plants vs Zombies', icon: 'mdi:flower-tulip' },
  { name: 'Geometry Dash', icon: 'mdi:triangle' },
  { name: 'Stardew Valley', icon: 'mdi:tractor' },
  { name: 'Terraria', icon: 'mdi:tree' },
  { name: 'Bloons TD', icon: 'mdi:balloon' },
  { name: 'Slay the Spire', icon: 'mdi:cards-outline' },
  { name: 'Plague Inc', icon: 'mdi:virus' },
  { name: 'Monument Valley', icon: 'mdi:maze' },
  { name: 'Jetpack Joyride', icon: 'mdi:rocket' },
  { name: 'Fruit Ninja', icon: 'mdi:fruit-watermelon' },
  { name: 'Temple Run', icon: 'mdi:run' },
  { name: 'Doodle Jump', icon: 'mdi:arrow-up-bold' },
  { name: 'Crossy Road', icon: 'mdi:chicken' },
  { name: 'Smash Hit', icon: 'mdi:diamond' },
  { name: 'Hill Climb Racing', icon: 'mdi:car' },
  { name: 'Bad Piggies', icon: 'mdi:pig' },
  { name: 'Cut the Rope', icon: 'mdi:link-variant' },
  { name: 'Where is My Water', icon: 'mdi:water' },
  { name: 'Tiny Wings', icon: 'mdi:bird' },
  { name: "Five Nights at Freddy's", icon: 'mdi:robot' },
  { name: 'Brawlhalla', icon: 'mdi:sword-cross' },
  { name: 'Smite', icon: 'mdi:lightning-bolt' },
  { name: 'Vainglory', icon: 'mdi:sword' },
  { name: 'Ludo King', icon: 'mdi:dice-6' },
  { name: '8 Ball Pool', icon: 'mdi:billiards' },
  { name: 'Dragon Ball Legends', icon: 'mdi:star-circle' },
  { name: 'Marvel Strike Force', icon: 'mdi:shield-cross' },
  { name: 'SimCity', icon: 'mdi:city' },
  { name: 'The Sims', icon: 'mdi:account-supervisor' },
  { name: 'Disney Emoji Blitz', icon: 'mdi:emoticon-happy' },
  { name: 'Mario Party', icon: 'mdi:dice-4' },
  { name: 'Kirby', icon: 'mdi:star' },
  { name: 'Zelda', icon: 'mdi:shield-sword-outline' },
  { name: 'Animal Crossing', icon: 'mdi:leaf' },
  { name: 'Splatoon', icon: 'mdi:water-polo' }
];

// ==================== VALIDATION ====================
function validateConfig() {
  if (!Number.isInteger(SYS_TARGET) || SYS_TARGET < 0 || SYS_TARGET > 100) {
    throw new Error('SYS_TARGET must be a whole number between 0 and 100.');
  }

  if (!Number.isInteger(GAME_TARGET) || GAME_TARGET < 0 || GAME_TARGET > 100) {
    throw new Error('GAME_TARGET must be a whole number between 0 and 100.');
  }

  if (SYS_TARGET > SYSTEM_APPS.length) {
    throw new Error(`SYS_TARGET exceeds available apps: ${SYSTEM_APPS.length}`);
  }

  if (GAME_TARGET > GAMES.length) {
    throw new Error(`GAME_TARGET exceeds available games: ${GAMES.length}`);
  }

  if (!['png', 'webp'].includes(FORMAT)) {
    throw new Error('FORMAT must be png or webp.');
  }

  if (!Number.isInteger(OUT_SIZE) || OUT_SIZE < 128 || OUT_SIZE > 4096) {
    throw new Error('OUT_SIZE must be between 128 and 4096.');
  }

  if (!Number.isInteger(QUALITY) || QUALITY < 1 || QUALITY > 100) {
    throw new Error('QUALITY must be between 1 and 100.');
  }
}

// ==================== UTILS ====================
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function superellipsePath(ctx, cx, cy, a, b, n = 5, steps = 280) {
  ctx.beginPath();

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);

    const x = cx + a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const y = cy + b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);

    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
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
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = Math.floor(Math.random() * 7);
  }

  nctx.putImageData(img, 0, 0);
  return nc;
}

const noiseCanvas = createFrostNoise();

function sanitizeFilename(name) {
  let s = String(name || 'icon')
    .replace(/[:\\/*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^\w\-_.\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 80);

  return s || 'icon';
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

// ==================== SIMPLE ICONS ====================
const simpleMap = new Map();

async function initSimpleIcons() {
  try {
    const mod = await import('simple-icons');
    let count = 0;

    for (const v of Object.values(mod)) {
      if (v && typeof v === 'object' && v.path && (v.slug || v.title)) {
        if (v.slug) simpleMap.set(v.slug.toLowerCase(), v.path);

        if (v.title) {
          simpleMap.set(
            v.title.toLowerCase().replace(/[^a-z0-9]/g, ''),
            v.path
          );
        }

        count++;
      }
    }

    console.log(`📚 Simple Icons: ${count}`);
  } catch (e) {
    console.log('⚠️ simple-icons:', e.message);
  }
}

// ==================== ICON FETCHER ====================
async function fetchIconSvg(iconSpec) {
  if (!iconSpec || !iconSpec.includes(':')) return null;

  const [prefix, ...parts] = iconSpec.split(':');
  const name = parts.join(':');

  if (prefix === 'simple') {
    const key = name.toLowerCase();
    const keyClean = key.replace(/[^a-z0-9]/g, '');

    if (simpleMap.has(key)) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(key)}"/></svg>`;
    }

    if (simpleMap.has(keyClean)) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(keyClean)}"/></svg>`;
    }

    return null;
  }

  if (prefix === 'mdi' || prefix === 'game-icons') {
    const url = `https://api.iconify.design/${prefix}/${name}.svg`;

    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(20000),
          headers: {
            'User-Agent': 'GLASSORA-Icon-Builder/1.0'
          }
        });

        if (res.status === 404) return null;

        if (res.ok) {
          const svg = await res.text();

          if (
            svg.includes('<svg') &&
            svg.includes('</svg>') &&
            !svg.includes('Icon not found')
          ) {
            return svg;
          }
        }
      } catch (e) {
        console.log(`  ⚠️ Fetch ${attempt}/4: ${iconSpec}`);
      }

      if (attempt < 4) {
        await sleep(attempt * 1500);
      }
    }
  }

  return null;
}

// ==================== LOCAL GAME FALLBACK ====================
function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createLocalGameSvg(item) {
  const name = String(item.name || 'GAME');
  const icon = String(item.icon || '');

  // Minecraft: cube
  if (icon === 'mdi:cube-outline') {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
        <g fill="none" stroke="#fff" stroke-width="13"
           stroke-linejoin="round" stroke-linecap="round">
          <path d="M128 22 224 75 128 130 32 75Z"/>
          <path d="M32 75v106l96 54V130"/>
          <path d="M224 75v106l-96 54"/>
          <path d="M80 49l96 54"/>
          <path d="M80 102v54l48 27"/>
        </g>
      </svg>`;
  }

  // Free Fire: flame
  if (icon === 'mdi:fire') {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
        <path fill="#fff"
          d="M139 12c12 43-17 57-6 91 7-17 20-27 35-39
          43 47 61 83 47 124-13 39-49 61-91 61
          -48 0-87-33-87-82 0-38 22-70 58-107
          -2 36 6 53 20 65 20-31 31-65 24-113Z"/>
        <path fill="#fff"
          d="M130 139c-5 23-30 38-30 67 0 19 13 33 31 33
          21 0 35-15 35-36 0-22-16-42-36-64Z"/>
      </svg>`;
  }

  // Other games: unique initials inside a geometric emblem
  const words = name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const initials = (
    words.length > 1
      ? words.map(w => w[0]).join('')
      : (words[0] || 'G').slice(0, 2)
  ).toUpperCase().slice(0, 3);

  let hash = 0;

  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  }

  const angle = Math.abs(hash % 360);

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
      <g fill="none" stroke="#fff" stroke-linejoin="round">
        <path stroke-width="12"
          d="M128 18 224 73 224 183 128 238 32 183 32 73Z"/>
        <path stroke-width="7"
          d="M128 38 205 82 205 174 128 218 51 174 51 82Z"
          opacity=".65"/>
        <path stroke-width="5"
          d="M128 18v40 M224 73l-35 20 M32 73l35 20"
          opacity=".8"/>
      </g>
      <g transform="rotate(${angle} 128 128)">
        <circle cx="128" cy="128" r="57"
          fill="none" stroke="#fff" stroke-width="5" opacity=".35"/>
      </g>
      <text x="128" y="148"
        text-anchor="middle"
        font-family="Arial, sans-serif"
        font-size="${initials.length > 2 ? 42 : 62}"
        font-weight="bold"
        fill="#fff">${escapeXml(initials)}</text>
    </svg>`;
}

// ==================== SVG → SILVER CANVAS ====================
async function svgStringToSilver(svg) {
  try {
    const cleaned = svg
      .replace(/<rect[^>]*(width="100%"|width="24"|viewBox)[^>]*>/gi, '')
      .replace(/fill="(?!none)[^"]*"/g, 'fill="#ffffff"')
      .replace(/stroke="(?!none)[^"]*"/g, 'stroke="#ffffff"');

    const png = await sharp(Buffer.from(cleaned), { density: 300 })
      .resize(G, G, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      })
      .png()
      .toBuffer();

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
    console.log('svgStringToSilver:', e.message);
    return null;
  }
}

function trimCanvasToContent(canvas) {
  const W = canvas.width;
  const H = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, W, H).data;

  let minX = W;
  let minY = H;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0) return canvas;

  const pad = 4;

  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(W - 1, maxX + pad);
  maxY = Math.min(H - 1, maxY + pad);

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;

  const out = createCanvas(w, h);

  out.getContext('2d').drawImage(
    canvas,
    minX, minY, w, h,
    0, 0, w, h
  );

  return out;
}

// ==================== GLASS ENGINE (APPROVED) ====================
let BASE_GLASS = null;

function buildBaseGlass() {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');

  const cx = S / 2;
  const cy = S / 2;
  const a = 460;
  const b = 460;
  const n = 5;

  ctx.save();

  ctx.shadowColor = 'rgba(0,0,0,0.20)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;

  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.fillStyle = 'rgba(255,255,255,0.001)';
  ctx.fill();

  ctx.restore();

  ctx.save();

  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.clip();

  const body = ctx.createLinearGradient(cx, cy - b, cx, cy + b);

  body.addColorStop(0.00, 'rgba(235,233,244,0.22)');
  body.addColorStop(0.25, 'rgba(205,202,216,0.14)');
  body.addColorStop(0.55, 'rgba(175,172,188,0.09)');
  body.addColorStop(0.82, 'rgba(155,152,168,0.11)');
  body.addColorStop(1.00, 'rgba(225,223,236,0.18)');

  ctx.fillStyle = body;
  ctx.fillRect(0, 0, S, S);

  const topMist = ctx.createLinearGradient(
    cx, cy - b, cx, cy + b * 0.16
  );

  topMist.addColorStop(0.00, 'rgba(255,255,255,0.16)');
  topMist.addColorStop(0.36, 'rgba(255,255,255,0.04)');
  topMist.addColorStop(1.00, 'rgba(255,255,255,0)');

  ctx.fillStyle = topMist;
  ctx.fillRect(0, 0, S, S);

  const botShade = ctx.createLinearGradient(
    cx, cy + b * 0.50, cx, cy + b
  );

  botShade.addColorStop(0.00, 'rgba(20,16,28,0)');
  botShade.addColorStop(0.85, 'rgba(20,16,28,0.03)');
  botShade.addColorStop(1.00, 'rgba(255,255,255,0.14)');

  ctx.fillStyle = botShade;
  ctx.fillRect(0, cy + b * 0.50, S, b * 0.50);

  ctx.save();
  ctx.globalAlpha = 0.45;

  for (let x = 0; x < S; x += 256) {
    for (let y = 0; y < S; y += 256) {
      ctx.drawImage(noiseCanvas, x, y);
    }
  }

  ctx.restore();

  ctx.save();

  superellipsePath(ctx, cx, cy, a - 14, b - 14, n);

  const groove = ctx.createLinearGradient(
    cx - a, cy - b, cx + a, cy + b
  );

  groove.addColorStop(0.00, 'rgba(0,0,0,0.03)');
  groove.addColorStop(0.45, 'rgba(0,0,0,0.10)');
  groove.addColorStop(1.00, 'rgba(0,0,0,0.18)');

  ctx.strokeStyle = groove;
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.restore();

  ctx.save();

  superellipsePath(ctx, cx, cy, a - 20, b - 20, n);

  const innerLight = ctx.createLinearGradient(
    cx - a, cy - b, cx + a, cy + b
  );

  innerLight.addColorStop(0.00, 'rgba(255,255,255,0.64)');
  innerLight.addColorStop(0.32, 'rgba(255,255,255,0.16)');
  innerLight.addColorStop(0.65, 'rgba(255,255,255,0.04)');
  innerLight.addColorStop(1.00, 'rgba(255,255,255,0.18)');

  ctx.strokeStyle = innerLight;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.restore();
  ctx.restore();

  superellipsePath(ctx, cx, cy, a - 2, b - 2, n);

  const outerRim = ctx.createLinearGradient(
    cx - a, cy - b, cx + a, cy + b
  );

  outerRim.addColorStop(0.00, 'rgba(255,255,255,0.86)');
  outerRim.addColorStop(0.30, 'rgba(248,246,255,0.42)');
  outerRim.addColorStop(0.65, 'rgba(225,223,235,0.22)');
  outerRim.addColorStop(1.00, 'rgba(255,255,255,0.50)');

  ctx.strokeStyle = outerRim;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  return canvas;
}

function renderGlassify(logoCanvas) {
  if (!BASE_GLASS) BASE_GLASS = buildBaseGlass();

  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');

  ctx.drawImage(BASE_GLASS, 0, 0);

  if (logoCanvas) {
    const aspect = logoCanvas.width / logoCanvas.height;

    let maxW;
    let maxH;

    if (aspect >= 2.2) {
      maxW = S * 0.70;
      maxH = S * 0.46;
    } else if (aspect >= 1.45) {
      maxW = S * 0.64;
      maxH = S * 0.50;
    } else if (aspect <= 0.72) {
      maxW = S * 0.46;
      maxH = S * 0.60;
    } else {
      maxW = S * 0.54;
      maxH = S * 0.54;
    }

    let scale = Math.min(
      maxW / logoCanvas.width,
      maxH / logoCanvas.height
    );

    const maxDim = Math.max(
      logoCanvas.width,
      logoCanvas.height
    ) * scale;

    if (maxDim < S * 0.42) {
      scale *= (S * 0.44) / maxDim;
    }

    const gw = Math.round(logoCanvas.width * scale);
    const gh = Math.round(logoCanvas.height * scale);
    const gx = Math.round((S - gw) / 2);
    const gy = Math.round((S - gh) / 2);

    ctx.save();

    ctx.shadowColor = 'rgba(0,0,0,0.36)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;

    ctx.drawImage(logoCanvas, gx, gy, gw, gh);

    ctx.restore();

    if (aspect > 1.55) {
      const d = Math.max(1, Math.round(S * 0.0018));

      const offsets = [
        [-d, 0], [d, 0], [0, -d], [0, d],
        [-d, -d], [d, d], [-d, d], [d, -d]
      ];

      for (const [ox, oy] of offsets) {
        ctx.drawImage(logoCanvas, gx + ox, gy + oy, gw, gh);
      }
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
  if (!usedNamesByFolder[folder]) {
    usedNamesByFolder[folder] = new Set();
  }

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

// ==================== PROCESS ITEMS ====================
async function processItems(items, folder, target, manifest, opts = {}) {
  await fs.mkdir(path.join(OUT_DIR, folder), { recursive: true });

  if (!Number.isInteger(target) || target < 0 || target > items.length) {
    throw new Error(`Invalid target for ${folder}: ${target}`);
  }

  let done = 0;

  for (const item of items) {
    if (done >= target) break;

    let svg = await fetchIconSvg(item.icon);
    let usedIcon = item.icon;
    let usedFallback = false;

    // Local fallback for unavailable game icons
    if (!svg && opts.useLocalGameFallback) {
      svg = createLocalGameSvg(item);
      usedIcon = `local:${sanitizeFilename(item.name).toLowerCase()}`;
      usedFallback = true;

      console.log(`  ⚠️ ${item.name}: local fallback`);
    }

    if (!svg) {
      console.log(`  ✖ Skip ${item.name}: icon unavailable`);
      continue;
    }

    let logo = await svgStringToSilver(svg);

    // Fallback if SVG conversion fails
    if (!logo && opts.useLocalGameFallback && !usedFallback) {
      logo = await svgStringToSilver(createLocalGameSvg(item));
      usedIcon = `local:${sanitizeFilename(item.name).toLowerCase()}`;
      usedFallback = true;

      console.log(`  ⚠️ ${item.name}: conversion fallback`);
    }

    if (!logo) {
      console.log(`  ✖ Skip ${item.name}: conversion failed`);
      continue;
    }

    const fileName = uniqueFileName(folder, item.name);

    const outPath = path.join(
      OUT_DIR,
      folder,
      `${fileName}.${FORMAT}`
    );

    const finalCanvas = renderGlassify(logo);

    const buf = FORMAT === 'png'
      ? finalCanvas.toBuffer('image/png')
      : finalCanvas.toBuffer('image/webp', QUALITY);

    await fs.writeFile(outPath, buf);

    manifest.push({
      name: item.name,
      file: `${folder}/${fileName}.${FORMAT}`,
      icon: usedIcon,
      source: usedIcon.split(':')[0],
      fallback: usedFallback
    });

    done++;

    if (done % 10 === 0 || done === target) {
      console.log(`  ✓ [${folder}] ${done}/${target} — ${item.name}`);
    }

    await sleep(80);
  }

  console.log(`✅ [${folder}]: ${done}/${target}`);

  if (done !== target) {
    throw new Error(
      `${folder}: expected ${target} icons but generated ${done}`
    );
  }

  return done;
}

// ==================== PREVIEW ====================
async function makePreview(manifestSubset, outFile) {
  if (!manifestSubset.length) return;

  const sample = manifestSubset.slice(0, 100);
  const cols = 10;
  const cell = 140;
  const rows = Math.ceil(sample.length / cols);

  const canvas = createCanvas(cols * cell, rows * cell);
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(
    0, 0, canvas.width, canvas.height
  );

  bg.addColorStop(0, '#1a0b3d');
  bg.addColorStop(0.5, '#132b6b');
  bg.addColorStop(1, '#071133');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const glow = ctx.createRadialGradient(
    canvas.width * 0.3,
    canvas.height * 0.7,
    10,
    canvas.width * 0.3,
    canvas.height * 0.7,
    canvas.width * 0.7
  );

  glow.addColorStop(0, 'rgba(56,139,253,0.55)');
  glow.addColorStop(1, 'rgba(56,139,253,0)');

  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < sample.length; i++) {
    try {
      const img = await loadImage(
        path.join(OUT_DIR, sample[i].file)
      );

      ctx.drawImage(
        img,
        (i % cols) * cell + 10,
        Math.floor(i / cols) * cell + 10,
        cell - 20,
        cell - 20
      );
    } catch (e) {
      console.log(`Preview warning: ${sample[i].name}`);
    }
  }

  await fs.writeFile(
    outFile,
    canvas.toBuffer('image/jpeg', 88)
  );

  console.log(`✅ ${outFile}`);
}

// ==================== ZIP ====================
async function makeZip() {
  const hasManifest = await fileExists('manifest.json');

  await new Promise((resolve, reject) => {
    const output = createWriteStream('glassora_200.zip');
    const archive = archiver('zip', {
      zlib: { level: 6 }
    });

    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);

    archive.pipe(output);
    archive.directory(OUT_DIR, false);

    if (hasManifest) {
      archive.file('manifest.json', {
        name: 'manifest.json'
      });
    }

    archive.finalize();
  });

  const st = await fs.stat('glassora_200.zip');

  console.log(
    `✅ ZIP ready: ${(st.size / 1024 / 1024).toFixed(1)} MB`
  );
}

// ==================== MAIN ====================
async function main() {
  validateConfig();

  console.log(
    `🎯 GLASSORA v13 — System: ${SYS_TARGET} + Games: ${GAME_TARGET}`
  );

  // Remove old generated files to prevent stale icons in the ZIP
  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.rm('manifest.json', { force: true });
  await fs.rm('preview_system.jpg', { force: true });
  await fs.rm('preview_games.jpg', { force: true });

  await fs.mkdir(OUT_DIR, { recursive: true });

  await initSimpleIcons();

  const sysManifest = [];
  const gameManifest = [];

  console.log(`\n📱 Processing ${SYS_TARGET} system apps...`);

  await processItems(
    SYSTEM_APPS,
    FOLDER_SYS,
    SYS_TARGET,
    sysManifest
  );

  console.log(`\n🎮 Processing ${GAME_TARGET} games...`);

  await processItems(
    GAMES,
    FOLDER_GAME,
    GAME_TARGET,
    gameManifest,
    { useLocalGameFallback: true }
  );

  // Final count validation
  if (sysManifest.length !== SYS_TARGET) {
    throw new Error(
      `System count mismatch: ${sysManifest.length}/${SYS_TARGET}`
    );
  }

  if (gameManifest.length !== GAME_TARGET) {
    throw new Error(
      `Game count mismatch: ${gameManifest.length}/${GAME_TARGET}`
    );
  }

  const allManifest = [...sysManifest, ...gameManifest];

  await fs.writeFile(
    'manifest.json',
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      engine: 'Glassora v13',
      counts: {
        system: sysManifest.length,
        games: gameManifest.length,
        total: allManifest.length
      },
      items: allManifest
    }, null, 2)
  );

  await makePreview(sysManifest, 'preview_system.jpg');
  await makePreview(gameManifest, 'preview_games.jpg');

  await makeZip();

  console.log('\n🎉 BUILD COMPLETED SUCCESSFULLY');
  console.log(`📱 System: ${sysManifest.length}/${SYS_TARGET}`);
  console.log(`🎮 Games: ${gameManifest.length}/${GAME_TARGET}`);
  console.log(`📦 Total: ${allManifest.length}`);
}

main().catch(error => {
  console.error('\n❌ BUILD FAILED');
  console.error(error);
  process.exit(1);
});
