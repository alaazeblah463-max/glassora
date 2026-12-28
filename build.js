import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

// ==================== CONFIG ====================
const SYS_TARGET  = parseInt(process.env.SYS_TARGET  || '100', 10);
const GAME_TARGET = parseInt(process.env.GAME_TARGET || '100', 10);
const OUT_SIZE    = parseInt(process.env.OUT_SIZE    || '1024', 10);
const FORMAT      = (process.env.FORMAT || 'png').toLowerCase();
const QUALITY     = parseInt(process.env.QUALITY     || '90', 10);
const OUT_DIR     = 'output';
const S           = 1024;
const G           = 768;
const FOLDER_SYS  = 'system_apps';
const FOLDER_GAME = 'ios_games';

// ==================== APPLE SYSTEM APPS ====================
// (bundleId → اسم العرض) — تطبيقات موجودة على iTunes
const APPLE_ITUNES_APPS = {
  'com.apple.AppStore': 'App Store',
  'com.apple.MobileStore': 'iTunes Store',
  'com.apple.store.Jolly': 'Apple Store',
  'com.apple.iBooks': 'Books',
  'com.apple.podcasts': 'Podcasts',
  'com.apple.tv': 'TV',
  'com.apple.Music': 'Music',
  'com.apple.Fitness': 'Fitness',
  'com.apple.Home': 'Home',
  'com.apple.findmy': 'Find My',
  'com.apple.Bridge': 'Watch',
  'com.apple.stocks': 'Stocks',
  'com.apple.Translate': 'Translate',
  'com.apple.Pages': 'Pages',
  'com.apple.Numbers': 'Numbers',
  'com.apple.Keynote': 'Keynote',
  'com.apple.mobilegarageband': 'GarageBand',
  'com.apple.iMovie': 'iMovie',
  'com.apple.tips': 'Tips',
  'com.apple.freeform': 'Freeform',
  'com.apple.journal': 'Journal',
  'com.apple.clips': 'Clips',
  'com.apple.Music.MusicMemorizer': 'Music Memos',
  'com.apple.Photo-Booth': 'Photo Booth',
  'com.apple.mobilelogic': 'Logic Pro',
  'com.apple.FinalCutApp': 'Final Cut Pro',
  'com.apple.classroom': 'Classroom',
  'com.apple.TestFlight': 'TestFlight',
  'com.apple.swiftplaygrounds': 'Swift Playgrounds',
  'com.apple.applesupport': 'Apple Support',
  'com.apple.music.classical': 'Apple Music Classical',
  'com.apple.shortcuts': 'Shortcuts'
};

// تطبيقات نظام iOS المدمجة (غير موجودة على iTunes) → اسم أيقونة MDI
const APPLE_MDI_APPS = {
  'Weather': 'weather-partly-cloudy',
  'Clock': 'clock-outline',
  'Phone': 'phone',
  'Messages': 'message-text',
  'Camera': 'camera',
  'Photos': 'image-multiple',
  'Safari': 'compass',
  'Calendar': 'calendar',
  'Notes': 'notebook',
  'Reminders': 'format-list-bulleted',
  'Maps': 'map-marker',
  'Health': 'heart',
  'Wallet': 'wallet',
  'Calculator': 'calculator',
  'Compass': 'compass-rose',
  'Voice Memos': 'waveform',
  'Settings': 'cog',
  'Files': 'folder',
  'Contacts': 'account-box',
  'FaceTime': 'video',
  'Mail': 'email',
  'Measure': 'ruler',
  'Magnifier': 'magnify',
  'Screen Time': 'timer-sand',
  'News': 'newspaper',
  'Passwords': 'form-textbox-password',
  'Find Devices': 'map-marker-radius',
  'Barcode Scanner': 'barcode-scan',
  'Code Scanner': 'qrcode-scan',
  'Level': 'angle-acute',
  'Remote': 'remote',
  'AirDrop': 'near-me',
  'Bluetooth': 'bluetooth',
  'Wi-Fi': 'wifi',
  'Cellular': 'signal',
  'Notifications': 'bell',
  'Focus': 'circle-half-full',
  'AirPlay': 'cast',
  'Screen Mirroring': 'cast-connected',
  'AirPrint': 'printer',
  'Sound Recognition': 'waveform',
  'Dictation': 'microphone',
  'Keyboard': 'keyboard',
  'Display': 'monitor',
  'Brightness': 'brightness-6',
  'Wallpaper': 'wallpaper',
  'Battery': 'battery',
  'Storage': 'harddisk',
  'Privacy': 'shield-lock',
  'Emergency': 'alarm-light',
  'SOS': 'phone-alert',
  'Tracking': 'crosshairs-gps',
  'Focus Modes': 'circle-half-full',
  'Location': 'crosshairs-gps',
  'Accessibility': 'human',
  'App Limits': 'timer',
  'Do Not Disturb': 'minus-circle',
  'Ringtones': 'music-note',
  'Vibration': 'vibrate',
  'Date & Time': 'calendar-clock',
  'Language': 'translate',
  'Update': 'update',
  'About': 'information',
  'Reset': 'refresh',
  'Backup': 'cloud-upload',
  'Family Sharing': 'account-group',
  'Sign in': 'login',
  'iCloud': 'cloud',
  'Apple ID': 'account-circle',
  'Payment': 'credit-card',
  'Subscriptions': 'autorenew'
};

// ==================== FAMOUS GAMES ====================
const FAMOUS_GAME_TERMS = [
  'minecraft','roblox','fortnite','pubg','call of duty mobile','genshin impact',
  'candy crush','pokemon go','among us','angry birds','need for speed',
  'asphalt','subway surfers','clash of clans','clash royale','brawl stars',
  'free fire','mobile legends','league of legends wild rift','solo leveling arise',
  'royal match','coin master','homescapes','gardenscapes','fishdom','toon blast',
  'words with friends','scrabble','chess','ludo king','8 ball pool',
  'dragon ball legends','marvel strike force','sim city','the sims mobile',
  'tetris','pac man','sonic','mario kart','fifa mobile','efootball',
  'nba 2k mobile','madden nfl mobile','real racing 3','csr racing 2',
  'mortal kombat mobile','tekken','final fantasy','hearthstone','stumble guys',
  'fall guys','golf clash','wordscapes','sudoku','solitaire','mahjong',
  'brain out','trivia crack','bingo blitz','bubble shooter','rise of kingdoms',
  'state of survival','raid shadow legends','afk arena','idle heroes',
  'clash royale','hay day','boom beach','bbq','dragon city','monster legends',
  'summoners war','puzzles and survival','puzzles and dragons','plants vs zombies',
  'geometry dash','stardew valley','terraria','bloons td 6','slay the spire',
  'plague inc','cultist simulator','monument valley','altos odyssey','alto',
  'jetpack joyride','fruit ninja','temple run','doodle jump','crossy road',
  'smash hit','hill climb racing','beach buggy racing','bad piggies','cut the rope',
  'where is my water','tiny wings','dumb ways to die','bendy','fnaf','five nights',
  'lego star wars','lego batman','lego marvel','brawlhalla','smite','vainglory'
];

const GAME_GENRE_TERMS = ['game','puzzle','racing','shooter','action','strategy',
  'adventure','simulation','arcade','board game','card game','rpg','casual',
  'mmo','sports game','fighting game','platformer','match 3','merge','idle',
  'battle royale','survival','trivia','word game','brain game'];

const COUNTRIES = ['us','gb','ca','au','de','fr','jp','kr','br','in'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ==================== UTILS ====================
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

// ==================== aHash ====================
function aHash(canvas) {
  const s = createCanvas(24, 24);
  const c = s.getContext('2d');
  c.drawImage(canvas, 0, 0, 24, 24);
  const d = c.getImageData(0,0,24,24).data;
  const vals = new Array(24*24);
  let sum = 0;
  for (let i = 0; i < vals.length; i++) {
    const v = (d[i*4]*0.299 + d[i*4+1]*0.587 + d[i*4+2]*0.114) * (d[i*4+3]/255);
    vals[i] = v; sum += v;
  }
  const avg = sum / vals.length;
  let bits = 0n;
  for (let i = 0; i < vals.length; i++) if (vals[i] > avg) bits |= (1n << BigInt(i));
  return bits;
}

// ==================== SVG helpers ====================
async function svgToCanvas(svgString) {
  const cleaned = svgString
    .replace(/<rect[^>]*(width="100%"|width="24"|viewBox)[^>]*>/gi,'')
    .replace(/fill="[^"]*"/g,'fill="#ffffff"')
    .replace(/stroke="[^"]*"/g,'stroke="#ffffff"');
  const png = await sharp(Buffer.from(cleaned), { density: 300 })
    .resize(G, G, { fit: 'contain', background: { r:0,g:0,b:0,alpha:0 } })
    .png().toBuffer();
  const img = await loadImage(png);
  const c = createCanvas(G, G);
  c.getContext('2d').drawImage(img, 0, 0, G, G);
  return c;
}

// تحويل أي canvas شفاف → شعار فضي (نفس ألوان Glassora)
function makeSilver(canvas) {
  const W = canvas.width, H = canvas.height;
  const d = canvas.getContext('2d').getImageData(0,0,W,H).data;
  const maskCanvas = createCanvas(W, H);
  const mctx = maskCanvas.getContext('2d');
  const mid = mctx.createImageData(W, H);
  for (let i = 0; i < W*H; i++) {
    const a = d[i*4+3] / 255;
    const boost = a > 0.06 ? Math.min(1, a * 1.15) : 0;
    mid.data[i*4] = 255; mid.data[i*4+1] = 255; mid.data[i*4+2] = 255;
    mid.data[i*4+3] = Math.round(boost * 255);
  }
  mctx.putImageData(mid, 0, 0);

  const out = createCanvas(W, H);
  const octx = out.getContext('2d');
  octx.drawImage(maskCanvas, 0, 0);
  octx.globalCompositeOperation = 'source-in';
  const grad = octx.createLinearGradient(0,0,0,H);
  grad.addColorStop(0.00,'#ffffff');
  grad.addColorStop(0.32,'#f9f9fd');
  grad.addColorStop(0.68,'#e6e5ee');
  grad.addColorStop(1.00,'#cac9d4');
  octx.fillStyle = grad; octx.fillRect(0,0,W,H);

  octx.globalCompositeOperation = 'source-atop';
  const puff = octx.createLinearGradient(0,0,0,H);
  puff.addColorStop(0.00,'rgba(255,255,255,0.72)');
  puff.addColorStop(0.28,'rgba(255,255,255,0.12)');
  puff.addColorStop(0.68,'rgba(0,0,0,0)');
  puff.addColorStop(1.00,'rgba(20,16,28,0.10)');
  octx.fillStyle = puff; octx.fillRect(0,0,W,H);

  return trimCanvasToContent(out);
}

function trimCanvasToContent(canvas) {
  const W = canvas.width, H = canvas.height;
  const d = canvas.getContext('2d').getImageData(0,0,W,H).data;
  let minX=W, minY=H, maxX=-1, maxY=-1;
  for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
    if (d[(y*W+x)*4+3] > 12) {
      if (x<minX) minX=x; if (x>maxX) maxX=x;
      if (y<minY) minY=y; if (y>maxY) maxY=y;
    }
  }
  if (maxX < 0) return canvas;
  const pad = 4;
  minX = Math.max(0, minX-pad); minY = Math.max(0, minY-pad);
  maxX = Math.min(W-1, maxX+pad); maxY = Math.min(H-1, maxY+pad);
  const w = maxX-minX+1, h = maxY-minY+1;
  const out = createCanvas(w, h);
  out.getContext('2d').drawImage(canvas, minX, minY, w, h, 0, 0, w, h);
  return out;
}

// ==================== GLASS ENGINE (approved) ====================
let BASE_GLASS = null;
function buildBaseGlass() {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const cx=S/2, cy=S/2, a=460, b=460, n=5;

  ctx.save();
  ctx.shadowColor='rgba(0,0,0,0.20)'; ctx.shadowBlur=18; ctx.shadowOffsetY=8;
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.fillStyle='rgba(255,255,255,0.001)'; ctx.fill();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a, b, n); ctx.clip();

  const body = ctx.createLinearGradient(cx, cy-b, cx, cy+b);
  body.addColorStop(0.00,'rgba(235,233,244,0.22)');
  body.addColorStop(0.25,'rgba(205,202,216,0.14)');
  body.addColorStop(0.55,'rgba(175,172,188,0.09)');
  body.addColorStop(0.82,'rgba(155,152,168,0.11)');
  body.addColorStop(1.00,'rgba(225,223,236,0.18)');
  ctx.fillStyle=body; ctx.fillRect(0,0,S,S);

  const topMist = ctx.createLinearGradient(cx, cy-b, cx, cy+b*0.16);
  topMist.addColorStop(0.00,'rgba(255,255,255,0.16)');
  topMist.addColorStop(0.36,'rgba(255,255,255,0.04)');
  topMist.addColorStop(1.00,'rgba(255,255,255,0)');
  ctx.fillStyle=topMist; ctx.fillRect(0,0,S,S);

  const botShade = ctx.createLinearGradient(cx, cy+b*0.50, cx, cy+b);
  botShade.addColorStop(0.00,'rgba(20,16,28,0)');
  botShade.addColorStop(0.85,'rgba(20,16,28,0.03)');
  botShade.addColorStop(1.00,'rgba(255,255,255,0.14)');
  ctx.fillStyle=botShade; ctx.fillRect(0, cy+b*0.50, S, b*0.50);

  ctx.save();
  ctx.globalAlpha=0.45;
  for (let x=0;x<S;x+=256) for (let y=0;y<S;y+=256) ctx.drawImage(noiseCanvas, x, y);
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a-14, b-14, n);
  const groove = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  groove.addColorStop(0.00,'rgba(0,0,0,0.03)');
  groove.addColorStop(0.45,'rgba(0,0,0,0.10)');
  groove.addColorStop(1.00,'rgba(0,0,0,0.18)');
  ctx.strokeStyle=groove; ctx.lineWidth=8; ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a-20, b-20, n);
  const innerLight = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  innerLight.addColorStop(0.00,'rgba(255,255,255,0.64)');
  innerLight.addColorStop(0.32,'rgba(255,255,255,0.16)');
  innerLight.addColorStop(0.65,'rgba(255,255,255,0.04)');
  innerLight.addColorStop(1.00,'rgba(255,255,255,0.18)');
  ctx.strokeStyle=innerLight; ctx.lineWidth=4; ctx.stroke();
  ctx.restore();
  ctx.restore();

  superellipsePath(ctx, cx, cy, a-2, b-2, n);
  const outerRim = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  outerRim.addColorStop(0.00,'rgba(255,255,255,0.86)');
  outerRim.addColorStop(0.30,'rgba(248,246,255,0.42)');
  outerRim.addColorStop(0.65,'rgba(225,223,235,0.22)');
  outerRim.addColorStop(1.00,'rgba(255,255,255,0.50)');
  ctx.strokeStyle=outerRim; ctx.lineWidth=3.5; ctx.stroke();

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
    if (aspect >= 2.2)       { maxW = S*0.70; maxH = S*0.46; }
    else if (aspect >= 1.45) { maxW = S*0.64; maxH = S*0.50; }
    else if (aspect <= 0.72) { maxW = S*0.46; maxH = S*0.60; }
    else                     { maxW = S*0.54; maxH = S*0.54; }

    let scale = Math.min(maxW / logoCanvas.width, maxH / logoCanvas.height);
    const maxDim = Math.max(logoCanvas.width, logoCanvas.height) * scale;
    if (maxDim < S * 0.42) scale *= (S * 0.44) / maxDim;

    const gw = Math.round(logoCanvas.width * scale);
    const gh = Math.round(logoCanvas.height * scale);
    const gx = Math.round((S - gw) / 2);
    const gy = Math.round((S - gh) / 2);

    ctx.save();
    ctx.shadowColor='rgba(0,0,0,0.36)'; ctx.shadowBlur=16; ctx.shadowOffsetY=7;
    ctx.drawImage(logoCanvas, gx, gy, gw, gh);
    ctx.restore();

    if (aspect > 1.55) {
      const d = Math.max(1, Math.round(S * 0.0018));
      const offsets = [[-d,0],[d,0],[0,-d],[0,d],[-d,-d],[d,d],[-d,d],[d,-d]];
      for (const [ox, oy] of offsets) ctx.drawImage(logoCanvas, gx+ox, gy+oy, gw, gh);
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

// ==================== iTunes ====================
async function itunesLookupBundle(bundleId) {
  try {
    const url = `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(bundleId)}&country=us`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const data = await res.json();
    const a = (data.results || [])[0];
    if (!a || !a.artworkUrl512) return null;
    return {
      id: String(a.trackId),
      bundleId: a.bundleId || bundleId,
      name: a.trackName || bundleId,
      iconUrl: a.artworkUrl512.replace(/512x512bb/, '1024x1024bb'),
      genre: a.primaryGenreName || 'Utilities'
    };
  } catch { return null; }
}

async function itunesSearch(term, country, limit = 200) {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=${limit}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (res.status === 429) { console.log('⏸ rate limit 45s'); await sleep(45000); return []; }
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || [])
      .filter(a => a.artworkUrl512)
      .map(a => ({
        id: String(a.trackId),
        bundleId: a.bundleId || '',
        name: a.trackName || '',
        genre: a.primaryGenreName || 'Utilities',
        iconUrl: a.artworkUrl512.replace(/512x512bb/, '1024x1024bb')
      }));
  } catch { return []; }
}

// ==================== MDI (Iconify) ====================
async function fetchMdiSvg(iconName) {
  try {
    const res = await fetch(`https://api.iconify.design/mdi/${iconName}.svg`, {
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; }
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

// ==================== LOGO SOURCES ====================
const seenHashes = new Set();

async function saveIcon(logoCanvas, folder, appName, ext, manifest, meta) {
  const hash = aHash(logoCanvas);
  if (seenHashes.has(hash)) return { ok: false, reason: 'dup-hash' };
  seenHashes.add(hash);

  const fileName = uniqueFileName(folder, appName);
  const outPath = path.join(OUT_DIR, folder, `${fileName}.${ext}`);

  const finalCanvas = renderGlassify(logoCanvas);
  const buf = FORMAT === 'png'
    ? finalCanvas.toBuffer('image/png')
    : finalCanvas.toBuffer('image/webp', QUALITY);
  await fs.writeFile(outPath, buf);

  manifest.push({ name: appName, file: `${folder}/${fileName}.${ext}`, ...meta });
  return { ok: true, fileName };
}

// جلب شعار MDI كـ canvas
async function getMdiLogo(iconName) {
  const svg = await fetchMdiSvg(iconName);
  if (!svg) return null;
  try {
    const c = await svgToCanvas(svg);
    return makeSilver(c);
  } catch { return null; }
}

// جلب شعار iTunes كـ canvas (استخراج قناع + تحويل فضي)
async function getItunesLogo(iconUrl) {
  try {
    const res = await fetch(iconUrl, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const img = await loadImage(buf);
    const c = createCanvas(G, G);
    const ctx = c.getContext('2d');
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, G, G);

    // استخراج القناع
    const d = ctx.getImageData(0, 0, G, G).data;
    let trans = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 60) trans++;
    const hasAlpha = trans > G * G * 0.02;

    const maskCanvas = createCanvas(G, G);
    const mctx = maskCanvas.getContext('2d');
    const mid = mctx.createImageData(G, G);

    if (hasAlpha) {
      for (let i = 0; i < G*G; i++) {
        const a = d[i*4+3] / 255;
        const boost = a > 0.06 ? Math.min(1, a * 1.15) : 0;
        mid.data[i*4] = 255; mid.data[i*4+1] = 255; mid.data[i*4+2] = 255;
        mid.data[i*4+3] = Math.round(boost * 255);
      }
    } else {
      // خلفية موحدة: استخراج بالفرق اللوني
      const avg = [0,0,0]; let cnt = 0;
      const cs = Math.max(8, Math.floor(G * 0.03));
      for (let k = 0; k < cs; k += 2) for (let t = 0; t < cs; t += 2) {
        for (const [x,y] of [[t,k],[G-1-t,k],[t,G-1-k],[G-1-t,G-1-k]]) {
          const i = (y*G+x)*4;
          avg[0]+=d[i]; avg[1]+=d[i+1]; avg[2]+=d[i+2]; cnt++;
        }
      }
      avg[0]/=cnt; avg[1]/=cnt; avg[2]/=cnt;
      const bgL = 0.299*avg[0] + 0.587*avg[1] + 0.114*avg[2];

      for (let i = 0; i < G*G; i++) {
        const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
        const dist = Math.hypot(r-avg[0], g-avg[1], b-avg[2]);
        const L = 0.299*r + 0.587*g + 0.114*b;
        const score = Math.max((dist - 30)/95, (Math.abs(L-bgL) - 22)/85);
        const a = Math.max(0, Math.min(1, score));
        mid.data[i*4] = 255; mid.data[i*4+1] = 255; mid.data[i*4+2] = 255;
        mid.data[i*4+3] = Math.round(a * 255);
      }
    }
    mctx.putImageData(mid, 0, 0);

    // تنظيف المكونات الصغيرة
    const maskData = mctx.getImageData(0, 0, G, G).data;
    const visited = new Uint8Array(G*G);
    const stack = new Int32Array(G*G);
    const keep = new Uint8Array(G*G);
    for (let i = 0; i < G*G; i++) {
      if (maskData[i*4+3] > 60 && !visited[i]) {
        let sp = 0; const pixels = [];
        stack[sp++] = i; visited[i] = 1;
        while (sp > 0) {
          const cur = stack[--sp];
          pixels.push(cur);
          const x = cur % G, y = (cur / G) | 0;
          if (x>0 && !visited[cur-1] && maskData[(cur-1)*4+3]>60) { visited[cur-1]=1; stack[sp++]=cur-1; }
          if (x<G-1 && !visited[cur+1] && maskData[(cur+1)*4+3]>60) { visited[cur+1]=1; stack[sp++]=cur+1; }
          if (y>0 && !visited[cur-G] && maskData[(cur-G)*4+3]>60) { visited[cur-G]=1; stack[sp++]=cur-G; }
          if (y<G-1 && !visited[cur+G] && maskData[(cur+G)*4+3]>60) { visited[cur+G]=1; stack[sp++]=cur+G; }
        }
        if (pixels.length >= 25) for (const px of pixels) keep[px] = 1;
      }
    }
    const cleanCanvas = createCanvas(G, G);
    const cctx = cleanCanvas.getContext('2d');
    const cid = cctx.createImageData(G, G);
    for (let i = 0; i < G*G; i++) {
      cid.data[i*4] = 255; cid.data[i*4+1] = 255; cid.data[i*4+2] = 255;
      cid.data[i*4+3] = keep[i] ? maskData[i*4+3] : 0;
    }
    cctx.putImageData(cid, 0, 0);

    // تحويل لشعار فضي
    const silver = makeSilver(cleanCanvas);
    return silver;
  } catch { return null; }
}

// ==================== PROCESS: SYSTEM APPS ====================
async function processSystemApps(manifest) {
  console.log(`\n🎯 Processing ${SYS_TARGET} system apps...`);
  await fs.mkdir(path.join(OUT_DIR, FOLDER_SYS), { recursive: true });
  const ext = FORMAT;
  let done = 0;

  // 1) تطبيقات iTunes
  for (const [bundleId, name] of Object.entries(APPLE_ITUNES_APPS)) {
    if (done >= SYS_TARGET) break;
    const item = await itunesLookupBundle(bundleId);
    let logo = null;
    if (item) {
      logo = await getItunesLogo(item.iconUrl);
      if (logo) {
        const res = await saveIcon(logo, FOLDER_SYS, name, ext, manifest,
          { source: 'itunes', bundleId, genre: 'System' });
        if (res.ok) {
          done++;
          console.log(`  ✓ [${done}/${SYS_TARGET}] ${name} (iTunes)`);
        }
      }
    }
    await sleep(400);
  }

  // 2) تطبيقات MDI (نظام مدمج)
  for (const [name, mdiName] of Object.entries(APPLE_MDI_APPS)) {
    if (done >= SYS_TARGET) break;
    const logo = await getMdiLogo(mdiName);
    if (logo) {
      const res = await saveIcon(logo, FOLDER_SYS, name, ext, manifest,
        { source: 'mdi', bundleId: `com.apple.${mdiName}`, genre: 'System' });
      if (res.ok) {
        done++;
        console.log(`  ✓ [${done}/${SYS_TARGET}] ${name} (MDI)`);
      }
    }
    await sleep(300);
  }

  console.log(`✅ System apps: ${done}/${SYS_TARGET}`);
  return done;
}

// ==================== PROCESS: GAMES ====================
async function processGames(manifest) {
  console.log(`\n🎮 Processing ${GAME_TARGET} games...`);
  await fs.mkdir(path.join(OUT_DIR, FOLDER_GAME), { recursive: true });
  const ext = FORMAT;
  const seenIds = new Set();
  let done = 0;

  // 1) ألعاب مشهورة بالاسم
  for (const term of FAMOUS_GAME_TERMS) {
    if (done >= GAME_TARGET) break;
    const items = await itunesSearch(term, 'us', 5);
    if (!items.length) { await sleep(2200); continue; }

    const termLower = term.toLowerCase();
    const picked = items.find(x => x.name.toLowerCase().includes(termLower)) || items[0];
    if (!picked || seenIds.has(picked.id)) { await sleep(2200); continue; }
    seenIds.add(picked.id);

    const logo = await getItunesLogo(picked.iconUrl);
    if (logo) {
      const res = await saveIcon(logo, FOLDER_GAME, picked.name, ext, manifest,
        { source: 'itunes', bundleId: picked.bundleId, genre: picked.genre });
      if (res.ok) {
        done++;
        console.log(`  ✓ [${done}/${GAME_TARGET}] ${picked.name}`);
      }
    }
    await sleep(2200);
  }

  // 2) استكمال بألعاب من التصنيفات
  if (done < GAME_TARGET) {
    console.log(`  ↳ Need ${GAME_TARGET - done} more games via categories...`);
    for (const country of COUNTRIES) {
      if (done >= GAME_TARGET) break;
      for (const term of GAME_GENRE_TERMS) {
        if (done >= GAME_TARGET) break;
        const items = await itunesSearch(term, country, 200);
        for (const item of items) {
          if (done >= GAME_TARGET) break;
          if (item.genre !== 'Games') continue;
          if (seenIds.has(item.id)) continue;
          seenIds.add(item.id);
          const logo = await getItunesLogo(item.iconUrl);
          if (logo) {
            const res = await saveIcon(logo, FOLDER_GAME, item.name, ext, manifest,
              { source: 'itunes', bundleId: item.bundleId, genre: item.genre });
            if (res.ok) {
              done++;
              if (done % 10 === 0) console.log(`  ✓ [${done}/${GAME_TARGET}] ${item.name}`);
            }
          }
        }
        await sleep(2000);
      }
    }
  }

  console.log(`✅ Games: ${done}/${GAME_TARGET}`);
  return done;
}

// ==================== PREVIEW ====================
async function makePreview(manifestSubset, outFile) {
  if (!manifestSubset.length) return;
  const sample = manifestSubset.slice(0, 100);
  const cols = 10, cell = 140;
  const rows = Math.ceil(sample.length / cols);
  const canvas = createCanvas(cols*cell, rows*cell);
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0, '#1a0b3d');
  bg.addColorStop(0.5, '#132b6b');
  bg.addColorStop(1, '#071133');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const glow = ctx.createRadialGradient(canvas.width*0.3, canvas.height*0.7, 10, canvas.width*0.3, canvas.height*0.7, canvas.width*0.7);
  glow.addColorStop(0, 'rgba(56,139,253,0.55)');
  glow.addColorStop(1, 'rgba(56,139,253,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < sample.length; i++) {
    try {
      const img = await loadImage(path.join(OUT_DIR, sample[i].file));
      ctx.drawImage(img, (i%cols)*cell+10, Math.floor(i/cols)*cell+10, cell-20, cell-20);
    } catch {}
  }
  await fs.writeFile(outFile, canvas.toBuffer('image/jpeg', 88));
  console.log(`✅ ${outFile}`);
}

// ==================== ZIP ====================
async function makeZip() {
  const hasManifest = await fileExists('manifest.json');
  await new Promise((resolve, reject) => {
    const output = createWriteStream('glassora_200.zip');
    const archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(OUT_DIR, false);
    if (hasManifest) archive.file('manifest.json', { name: 'manifest.json' });
    archive.finalize();
  });
  const st = await fs.stat('glassora_200.zip');
  console.log(`✅ ZIP ready: ${(st.size/1024/1024).toFixed(1)} MB`);
}

// ==================== MAIN ====================
async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  console.log(`🎯 Glassora v12 — System: ${SYS_TARGET} + Games: ${GAME_TARGET}`);

  const sysManifest = [];
  const gameManifest = [];

  await processSystemApps(sysManifest);
  await processGames(gameManifest);

  const allManifest = [...sysManifest, ...gameManifest];
  await fs.writeFile('manifest.json', JSON.stringify({
    generatedAt: new Date().toISOString(),
    engine: 'Glassora v12',
    counts: { system: sysManifest.length, games: gameManifest.length, total: allManifest.length },
    items: allManifest
  }, null, 2));

  await makePreview(sysManifest, 'preview_system.jpg');
  await makePreview(gameManifest, 'preview_games.jpg');
  await makeZip();

  console.log(`\n🎉 DONE: system=${sysManifest.length}, games=${gameManifest.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
