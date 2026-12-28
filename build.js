import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

// ==================== CONFIG ====================
const APP_TARGET   = parseInt(process.env.APP_TARGET  || '15000', 10);
const GAME_TARGET  = parseInt(process.env.GAME_TARGET || '15000', 10);
const OUT_SIZE     = parseInt(process.env.OUT_SIZE    || '512',   10);
const FORMAT       = (process.env.FORMAT || 'webp').toLowerCase();
const QUALITY      = parseInt(process.env.QUALITY     || '85',    10);
const OUT_DIR      = 'output';
const LIB_DIR      = 'logos-apps';
const S            = 1024;
const G            = 768;
const FOLDER_SYS   = 'ios_apps/system';
const FOLDER_STORE = 'ios_apps/store';
const FOLDER_GAMES = 'ios_games';

// ==================== CURATED ====================
const SYSTEM_APP_IDS = [
  '375380477','364709193','525463029','547997260','1108187390','1208220434',
  '1585430995','6444074924','6449924027','354844246','915249334','1130492359',
  '361309726','361304891','361285480','408709785','377298193','1213446313',
  '899247664','391867540','640199958','1208172726','1602102894','284993913'
];

const FAMOUS_APP_TERMS = [
  'instagram','whatsapp','facebook','youtube','tiktok','twitter','snapchat',
  'telegram','discord','linkedin','pinterest','reddit','wechat','line',
  'viber','signal','messenger','skype','zoom','slack','microsoft teams',
  'netflix','spotify','disney plus','hbo max','hulu','prime video',
  'youtube music','soundcloud','deezer','tidal','audible','twitch',
  'amazon','ebay','aliexpress','walmart','target','temu','shein','etsy',
  'ikea','costco','best buy',
  'paypal','venmo','cash app','robinhood','coinbase','binance',
  'kraken','crypto com','revolut','wise','chase','bank of america',
  'wells fargo','citibank','capital one',
  'uber eats','doordash','grubhub','mcdonalds','starbucks','dominos',
  'pizza hut','kfc','subway','taco bell','chipotle',
  'uber','lyft','airbnb','booking','expedia','tripadvisor','skyscanner',
  'google maps','waze','mapquest',
  'notion','trello','asana','clickup','evernote',
  'dropbox','google drive','microsoft onedrive','box','mega',
  'photoshop','lightroom','canva','vsco','snapseed','picsart','capcut',
  'inshot','pixlr','adobe express',
  'kindle','goodreads','medium','flipboard','feedly','scribd',
  'myfitnesspal','strava','fitbit','calm','headspace','noom',
  'duolingo','babbel','memrise','rosetta stone','anki',
  'shazam','imdb','letterboxd','yelp','foursquare','zomato','swiggy',
  'google photos','gmail','google docs','google calendar','google translate',
  'google chrome','google authenticator',
  'microsoft outlook','microsoft word','microsoft excel',
  'apple store','apple music','apple tv','apple books','apple podcasts',
  'yandex','vk','ok ru','mail ru','gosuslugi','chatgpt'
];

const FAMOUS_GAME_TERMS = [
  'minecraft','roblox','fortnite','pubg','call of duty mobile',
  'genshin impact','candy crush','pokemon go','among us','angry birds',
  'need for speed','asphalt','subway surfers','clash of clans','clash royale',
  'brawl stars','free fire','mobile legends','league of legends wild rift',
  'solo leveling arise','royal match','coin master','homescapes','gardenscapes',
  'fishdom','toon blast','words with friends','scrabble','chess',
  'ludo king','8 ball pool','dragon ball legends','marvel strike force',
  'sim city','the sims mobile','tetris','pac man','sonic','mario kart',
  'fifa mobile','efootball','nba 2k mobile','madden nfl mobile',
  'real racing 3','csr racing 2','mortal kombat mobile','tekken',
  'final fantasy','hearthstone','stumble guys','fall guys','golf clash',
  'wordscapes','sudoku','solitaire','mahjong','brain out','trivia crack',
  'bingo blitz','bubble shooter','rise of kingdoms','state of survival',
  'raid shadow legends','afk arena','idle heroes'
];

const GAME_TERMS = ['game','puzzle','racing','shooter','action','strategy',
  'adventure','simulation','arcade','board game','card game','rpg','casual',
  'mmo','sports game','fighting game','platformer','match 3','merge','idle',
  'battle royale','survival','trivia','word game','brain game'];

const APP_TERMS = ['app','social','photo','video','music','chat','messenger',
  'bank','shopping','weather','maps','travel','fitness','health','food',
  'education','book','news','productivity','business','finance','crypto',
  'dating','camera','editor','pdf','notes','calendar','browser','vpn',
  'security','cleaner','launcher','keyboard','wallpaper','podcast','translator',
  'delivery','wallet','scanner','file manager','password manager','habit tracker',
  'budget','invoice','flashcards','streaming','radio','newspaper','magazine'];

const COUNTRIES = ['us','gb','ca','au','de','fr','jp','kr','br','in','es','it','mx','nl','se','pl','tr','id','th','ru'];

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

async function fileExists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

function normalize(s) {
  return s.toLowerCase().replace(/&/g,'and').replace(/\+/g,'plus')
    .replace(/[^a-z0-9]+/g,'').trim();
}

function nameCandidates(name) {
  const raw = name.toLowerCase();
  const set = new Set();
  set.add(normalize(raw));
  const main = raw.split(/[:|\-–—(\[]/)[0];
  set.add(normalize(main));
  const noSuffix = main.replace(/\b(app|apps|pro|lite|free|mobile|official|edition|hd|4k|premium|plus|the|online|store)\b/g,' ');
  set.add(normalize(noSuffix));
  const words = noSuffix.trim().split(/\s+/).filter(Boolean);
  if (words[0]) set.add(normalize(words[0]));
  if (words[0] && words[1]) set.add(normalize(words[0]+words[1]));
  return [...set].filter(s => s.length >= 2);
}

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

// ==================== SIMPLE ICONS ====================
const simpleMap = new Map();
async function initSimpleIcons() {
  try {
    const mod = await import('simple-icons');
    let count = 0;
    for (const v of Object.values(mod)) {
      if (v && typeof v === 'object' && v.path && (v.slug || v.title)) {
        if (v.slug) simpleMap.set(normalize(v.slug), v.path);
        if (v.title) simpleMap.set(normalize(v.title), v.path);
        count++;
      }
    }
    console.log(`📚 Simple Icons: ${count}`);
  } catch (e) { console.log('⚠️ simple-icons:', e.message); }
}

// ==================== LOCAL LOGOS ====================
const localLogos = new Map();
async function walkSvgs(dir) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await walkSvgs(full);
    else if (e.isFile() && e.name.toLowerCase().endsWith('.svg')) {
      const slug = normalize(e.name.replace(/\.svg$/i,''));
      if (slug.length >= 2 && !localLogos.has(slug)) localLogos.set(slug, full);
    }
  }
}
async function initLocalLogos() {
  await walkSvgs(LIB_DIR);
  console.log(`📚 logos-apps: ${localLogos.size}`);
}

// ==================== SVG -> CANVAS ====================
async function svgStringToCanvas(svg) {
  const cleaned = svg.replace(/<rect[^>]*(width="100%"|width="24"|viewBox)[^>]*>/gi,'');
  const png = await sharp(Buffer.from(cleaned), { density: 300 })
    .resize(G, G, { fit:'contain', background:{r:0,g:0,b:0,alpha:0} }).png().toBuffer();
  const img = await loadImage(png);
  const c = createCanvas(G, G);
  c.getContext('2d').drawImage(img, 0, 0, G, G);
  return c;
}

// ==================== MASK EXTRACTION ====================
function extractMask(srcCanvas, fromStoreIcon) {
  const W = srcCanvas.width, H = srcCanvas.height;
  const d = srcCanvas.getContext('2d').getImageData(0,0,W,H).data;
  let trans = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 60) trans++;
  const hasAlpha = trans > W * H * 0.02;
  const mask = new Float32Array(W * H);

  if (hasAlpha) {
    for (let i = 0; i < W * H; i++) {
      const a = d[i*4+3] / 255;
      mask[i] = a > 0.06 ? Math.min(1, a * 1.15) : 0;
    }
  } else {
    const avg = [0,0,0]; let cnt = 0;
    const cs = Math.max(8, Math.floor(W * 0.03));
    const take = (x,y) => { const i=(y*W+x)*4; avg[0]+=d[i]; avg[1]+=d[i+1]; avg[2]+=d[i+2]; cnt++; };
    for (let k = 0; k < cs; k += 2) for (let t = 0; t < cs; t += 2) {
      take(t,k); take(W-1-t,k); take(t,H-1-k); take(W-1-t,H-1-k);
    }
    avg[0]/=cnt; avg[1]/=cnt; avg[2]/=cnt;

    let spread = 0, sc = 0;
    for (let k = 0; k < cs; k += 2) for (let t = 0; t < cs; t += 2) {
      for (const [x,y] of [[t,k],[W-1-t,k],[t,H-1-k],[W-1-t,H-1-k]]) {
        const i = (y*W+x)*4;
        spread += Math.abs(d[i]-avg[0]) + Math.abs(d[i+1]-avg[1]) + Math.abs(d[i+2]-avg[2]);
        sc++;
      }
    }
    spread /= sc;

    if (spread < 55) {
      const bgL = 0.299*avg[0] + 0.587*avg[1] + 0.114*avg[2];
      for (let i = 0; i < W * H; i++) {
        const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
        const dist = Math.hypot(r-avg[0], g-avg[1], b-avg[2]);
        const L = 0.299*r + 0.587*g + 0.114*b;
        const lumDiff = Math.abs(L - bgL);
        const score = Math.max((dist - 30)/95, (lumDiff - 22)/85);
        mask[i] = Math.max(0, Math.min(1, score));
      }
    } else {
      const small = createCanvas(32, 32);
      small.getContext('2d').drawImage(srcCanvas, 0, 0, 32, 32);
      const blurred = createCanvas(W, H);
      const bctx = blurred.getContext('2d');
      bctx.imageSmoothingEnabled = true;
      bctx.drawImage(small, 0, 0, W, H);
      const bd = bctx.getImageData(0,0,W,H).data;

      for (let i = 0; i < W * H; i++) {
        const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
        const L = 0.299*r + 0.587*g + 0.114*b;
        const bL = 0.299*bd[i*4] + 0.587*bd[i*4+1] + 0.114*bd[i*4+2];
        const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
        const sat = mx > 0 ? (mx-mn)/mx : 0;
        const score = Math.max((L-140)/95, (L-bL-18)/75, (sat-0.42)*1.1);
        mask[i] = Math.max(0, Math.min(1, score));
      }
    }
  }

  // Clean: remove isolated pixels + small components (<25px)
  const pass1 = new Float32Array(mask);
  for (let y = 1; y < H-1; y++) for (let x = 1; x < W-1; x++) {
    const i = y*W+x;
    if (mask[i] < 0.25) continue;
    let nb = 0;
    if (mask[i-1] > 0.25) nb++;
    if (mask[i+1] > 0.25) nb++;
    if (mask[i-W] > 0.25) nb++;
    if (mask[i+W] > 0.25) nb++;
    if (nb === 0) pass1[i] = 0;
  }

  const visited = new Uint8Array(W*H);
  const stack = new Int32Array(W*H);
  const comps = [];
  for (let i = 0; i < W*H; i++) {
    if (pass1[i] > 0.25 && !visited[i]) {
      let sp = 0; const pixels = [];
      stack[sp++] = i; visited[i] = 1;
      while (sp > 0) {
        const cur = stack[--sp];
        pixels.push(cur);
        const x = cur % W, y = (cur / W) | 0;
        if (x>0 && !visited[cur-1] && pass1[cur-1]>0.25) { visited[cur-1]=1; stack[sp++]=cur-1; }
        if (x<W-1 && !visited[cur+1] && pass1[cur+1]>0.25) { visited[cur+1]=1; stack[sp++]=cur+1; }
        if (y>0 && !visited[cur-W] && pass1[cur-W]>0.25) { visited[cur-W]=1; stack[sp++]=cur-W; }
        if (y<H-1 && !visited[cur+W] && pass1[cur+W]>0.25) { visited[cur+W]=1; stack[sp++]=cur+W; }
      }
      comps.push({ size: pixels.length, pixels });
    }
  }

  const cleaned = new Float32Array(W*H);
  let totalKept = 0, largestKept = 0;
  for (const c of comps) {
    if (c.size >= 25) {
      for (const px of c.pixels) cleaned[px] = mask[px];
      totalKept += c.size;
      if (c.size > largestKept) largestKept = c.size;
    }
  }

  const ratio = totalKept / (W*H);
  if (ratio < 0.012 || ratio > 0.78) return null;

  // Solid shape check (from store icon only)
  if (fromStoreIcon) {
    let minX=W, minY=H, maxX=-1, maxY=-1;
    for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
      if (cleaned[y*W+x] > 0.16) {
        if (x<minX) minX=x; if (x>maxX) maxX=x;
        if (y<minY) minY=y; if (y>maxY) maxY=y;
      }
    }
    if (maxX < 0) return null;
    const bw = maxX-minX+1, bh = maxY-minY+1;
    const boxFill = totalKept / (bw*bh);

    // Flood fill from bbox edges to find "outside"
    const outside = new Uint8Array(W*H);
    const stk = new Int32Array(W*H);
    let sp = 0;
    for (let x=minX; x<=maxX; x++) {
      for (const y of [minY, maxY]) {
        const i = y*W+x;
        if (cleaned[i] <= 0.16 && !outside[i]) { outside[i]=1; stk[sp++]=i; }
      }
    }
    for (let y=minY; y<=maxY; y++) {
      for (const x of [minX, maxX]) {
        const i = y*W+x;
        if (cleaned[i] <= 0.16 && !outside[i]) { outside[i]=1; stk[sp++]=i; }
      }
    }
    while (sp > 0) {
      const cur = stk[--sp];
      const x = cur % W, y = (cur / W) | 0;
      if (x>0 && !outside[cur-1] && cleaned[cur-1]<=0.16) { outside[cur-1]=1; stk[sp++]=cur-1; }
      if (x<W-1 && !outside[cur+1] && cleaned[cur+1]<=0.16) { outside[cur+1]=1; stk[sp++]=cur+1; }
      if (y>0 && !outside[cur-W] && cleaned[cur-W]<=0.16) { outside[cur-W]=1; stk[sp++]=cur-W; }
      if (y<H-1 && !outside[cur+W] && cleaned[cur+W]<=0.16) { outside[cur+W]=1; stk[sp++]=cur+W; }
    }
    let holes = 0;
    for (let y=minY; y<=maxY; y++) for (let x=minX; x<=maxX; x++) {
      const i = y*W+x;
      if (cleaned[i] <= 0.16 && !outside[i]) holes++;
    }
    // SOLID SHAPE: high fill, near-square bbox, no meaningful holes
    const aspect = bw / bh;
    if (boxFill > 0.70 && aspect > 0.80 && aspect < 1.25 && holes < 30) return null;
    if (boxFill > 0.78) return null;
  }

  if (largestKept / totalKept < 0.25) return null;

  return { mask: cleaned, W, H };
}

// ==================== SILVER ====================
function makeSilverCanvas(maskData) {
  const { mask, W, H } = maskData;
  const mCanvas = createCanvas(W, H);
  const mctx = mCanvas.getContext('2d');
  const mid = mctx.createImageData(W, H);
  for (let i = 0; i < W*H; i++) {
    const a = Math.max(0, Math.min(1, (mask[i] - 0.08) / 0.82));
    mid.data[i*4]=255; mid.data[i*4+1]=255; mid.data[i*4+2]=255;
    mid.data[i*4+3] = Math.round(a * 255);
  }
  mctx.putImageData(mid, 0, 0);

  const out = createCanvas(W, H);
  const octx = out.getContext('2d');
  octx.drawImage(mCanvas, 0, 0);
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

// ==================== QUALITY CHECK ====================
function checkFinalQuality(canvas) {
  const size = 200;
  const small = createCanvas(size, size);
  small.getContext('2d').drawImage(canvas, 0, 0, size, size);
  const d = small.getContext('2d').getImageData(0,0,size,size).data;
  const visited = new Uint8Array(size*size);
  const stack = new Int32Array(size*size);
  const sizes = [];

  for (let i = 0; i < size*size; i++) {
    if (d[i*4+3] > 80 && !visited[i]) {
      let sp=0, cnt=0;
      stack[sp++]=i; visited[i]=1;
      while (sp>0) {
        const cur = stack[--sp]; cnt++;
        const x = cur%size, y = (cur/size)|0;
        if (x>0 && !visited[cur-1] && d[(cur-1)*4+3]>80) { visited[cur-1]=1; stack[sp++]=cur-1; }
        if (x<size-1 && !visited[cur+1] && d[(cur+1)*4+3]>80) { visited[cur+1]=1; stack[sp++]=cur+1; }
        if (y>0 && !visited[cur-size] && d[(cur-size)*4+3]>80) { visited[cur-size]=1; stack[sp++]=cur-size; }
        if (y<size-1 && !visited[cur+size] && d[(cur+size)*4+3]>80) { visited[cur+size]=1; stack[sp++]=cur+size; }
      }
      sizes.push(cnt);
    }
  }
  sizes.sort((a,b)=>b-a);
  const total = sizes.reduce((a,b)=>a+b,0);
  const largest = sizes[0] || 0;
  if (total < 400) return { ok: false, reason: 'sparse' };
  if (largest / total < 0.25) return { ok: false, reason: 'scattered' };
  const tinyComps = sizes.slice(1).filter(s=>s<6).length;
  if (tinyComps > 8) return { ok: false, reason: 'speckles' };
  return { ok: true };
}

// ==================== aHASH ====================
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

// ==================== LOGO RESOLUTION ====================
async function getSilverLogo(item) {
  const cands = nameCandidates(item.name);
  for (const c of cands) {
    if (simpleMap.has(c)) {
      try {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(c)}"/></svg>`;
        const raw = await svgStringToCanvas(svg);
        const md = extractMask(raw, false);
        if (md) {
          const silver = makeSilverCanvas(md);
          if (checkFinalQuality(silver).ok) return { canvas: silver, source: 'simple' };
        }
      } catch {}
    }
  }
  for (const c of cands) {
    if (localLogos.has(c)) {
      try {
        const buf = await fs.readFile(localLogos.get(c));
        const raw = await svgStringToCanvas(buf.toString('utf8'));
        const md = extractMask(raw, false);
        if (md) {
          const silver = makeSilverCanvas(md);
          if (checkFinalQuality(silver).ok) return { canvas: silver, source: 'local' };
        }
      } catch {}
    }
  }
  for (const c of cands.slice(0, 2)) {
    try {
      const res = await fetch(`https://cdn.simpleicons.org/${c}/ffffff`, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const svg = await res.text();
        if (svg.includes('<svg')) {
          const raw = await svgStringToCanvas(svg);
          const md = extractMask(raw, false);
          if (md) {
            const silver = makeSilverCanvas(md);
            if (checkFinalQuality(silver).ok) return { canvas: silver, source: 'cdn' };
          }
        }
      }
    } catch {}
  }
  try {
    const res = await fetch(item.iconUrl, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      const img = await loadImage(buf);
      const c = createCanvas(G, G);
      const ctx = c.getContext('2d');
      const side = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, G, G);
      const md = extractMask(c, true);
      if (md) {
        const silver = makeSilverCanvas(md);
        if (checkFinalQuality(silver).ok) return { canvas: silver, source: 'extract' };
      }
    }
  } catch {}
  return null;
}

// ==================== GLASS ENGINE ====================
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

// ==================== iTUNES FETCH ====================
function pickIconUrl(a) {
  const base = a.artworkUrl512 || a.artworkUrl100;
  if (!base) return null;
  return base.replace(/512x512bb/, '1024x1024bb').replace(/100x100bb/, '1024x1024bb');
}

async function itunesLookup(id) {
  try {
    const url = `https://itunes.apple.com/lookup?id=${id}&country=us`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const a = (data.results || [])[0];
    if (!a) return null;
    const iconUrl = pickIconUrl(a);
    if (!iconUrl) return null;
    return {
      id: String(a.trackId),
      bundleId: a.bundleId || '',
      name: a.trackName || '',
      genre: a.primaryGenreName || 'Utilities',
      iconUrl
    };
  } catch { return null; }
}

async function itunesSearch(term, country, limit = 200) {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=${limit}`;
    const res = await fetch(url);
    if (res.status === 429) { console.log('⏸ rate limit 45s'); await sleep(45000); return []; }
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map(a => ({
      id: String(a.trackId),
      bundleId: a.bundleId || '',
      name: a.trackName || '',
      genre: a.primaryGenreName || 'Utilities',
      iconUrl: pickIconUrl(a)
    })).filter(x => x.iconUrl);
  } catch { return []; }
}

// ==================== FILE NAME ====================
const usedNames = new Set();
function uniqueFileName(folder, appName) {
  const base = sanitizeFilename(appName);
  const key = folder + '/' + base.toLowerCase();
  if (!usedNames.has(key)) {
    usedNames.add(key);
    return base;
  }
  let i = 2;
  while (true) {
    const candidate = `${base}_${i}`;
    const k = folder + '/' + candidate.toLowerCase();
    if (!usedNames.has(k)) {
      usedNames.add(k);
      return candidate;
    }
    i++;
  }
}

// ==================== PROCESS SINGLE ITEM ====================
const seenHashes = new Set();
const seenIds = new Set();

async function processItem(item, folder, ext) {
  if (seenIds.has(item.id)) return { ok: false, reason: 'dup-id' };
  const logo = await getSilverLogo(item);
  if (!logo) return { ok: false, reason: 'no-logo' };
  const hash = aHash(logo.canvas);
  if (seenHashes.has(hash)) return { ok: false, reason: 'dup-hash' };

  seenIds.add(item.id);
  seenHashes.add(hash);

  const name = uniqueFileName(folder, item.name);
  const outPath = path.join(OUT_DIR, folder, `${name}.${ext}`);

  const canvas = renderGlassify(logo.canvas);
  const buf = FORMAT === 'png'
    ? canvas.toBuffer('image/png')
    : canvas.toBuffer('image/webp', QUALITY);
  await fs.writeFile(outPath, buf);

  return { ok: true, source: logo.source, file: `${folder}/${name}.${ext}`, name, id: item.id };
}

// ==================== FOLDER PROCESSING ====================
async function processFolder(items, folder, target, ext, manifest) {
  await fs.mkdir(path.join(OUT_DIR, folder), { recursive: true });
  let done = 0;
  const stats = { dupId: 0, dupHash: 0, noLogo: 0 };
  const BATCH = 4;

  for (let i = 0; i < items.length && done < target; i += BATCH) {
    const batch = items.slice(i, i + BATCH);
    const results = await Promise.all(batch.map(async item => {
      try { return await processItem(item, folder, ext); }
      catch (e) { return { ok: false, reason: 'err:' + e.message }; }
    }));
    for (let j = 0; j < results.length; j++) {
      const r = results[j];
      if (r.ok && done < target) {
        done++;
        manifest.push({
          name: r.name,
          file: r.file,
          id: r.id,
          source: r.source,
          folder
        });
        if (done % 50 === 0) console.log(`  ✓ [${folder}] ${done}/${target} — ${r.name}`);
      } else if (!r.ok) {
        if (r.reason === 'dup-id') stats.dupId++;
        else if (r.reason === 'dup-hash') stats.dupHash++;
        else stats.noLogo++;
      }
    }
    if (done >= target) break;
  }
  console.log(`✅ [${folder}]: ${done}/${target} (dupId=${stats.dupId}, dupHash=${stats.dupHash}, noLogo=${stats.noLogo})`);
  return done;
}

// ==================== FETCH PIPELINE ====================
async function fetchSystemApps() {
  console.log('📥 Fetching system apps (Apple)...');
  const results = [];
  for (const id of SYSTEM_APP_IDS) {
    const item = await itunesLookup(id);
    if (item) results.push(item);
    await sleep(400);
  }
  console.log(`  ↳ Got ${results.length} system apps`);
  return results;
}

async function fetchFamousApps() {
  console.log('📥 Fetching famous apps...');
  const seen = new Set();
  const results = [];
  for (const term of FAMOUS_APP_TERMS) {
    const items = await itunesSearch(term, 'us', 5);
    if (items.length) {
      const first = items[0];
      const termLower = term.toLowerCase();
      const picked = items.find(x => x.name.toLowerCase().includes(termLower)) || first;
      if (!seen.has(picked.id) && picked.genre !== 'Games') {
        seen.add(picked.id);
        results.push(picked);
      }
    }
    await sleep(2200);
  }
  console.log(`  ↳ Got ${results.length} famous apps`);
  return results;
}

async function fetchFamousGames() {
  console.log('📥 Fetching famous games...');
  const seen = new Set();
  const results = [];
  for (const term of FAMOUS_GAME_TERMS) {
    const items = await itunesSearch(term, 'us', 5);
    if (items.length) {
      const first = items[0];
      const termLower = term.toLowerCase();
      const picked = items.find(x => x.name.toLowerCase().includes(termLower)) || first;
      if (!seen.has(picked.id)) {
        seen.add(picked.id);
        results.push(picked);
      }
    }
    await sleep(2200);
  }
  console.log(`  ↳ Got ${results.length} famous games`);
  return results;
}

async function fetchGenericApps(need) {
  console.log(`📥 Fetching generic apps (need ~${need})...`);
  const seen = new Set();
  const results = [];
  const targetPool = need * 2;

  for (const country of COUNTRIES) {
    if (results.length >= targetPool) break;
    for (const term of APP_TERMS) {
      if (results.length >= targetPool) break;
      const items = await itunesSearch(term, country, 200);
      for (const item of items) {
        if (item.genre === 'Games') continue;
        if (!seen.has(item.id)) {
          seen.add(item.id);
          results.push(item);
        }
      }
      console.log(`  [${country}/${term}] total=${results.length}/${targetPool}`);
      await sleep(2200);
    }
  }
  console.log(`  ↳ Got ${results.length} generic apps`);
  return results;
}

async function fetchGenericGames(need) {
  console.log(`📥 Fetching generic games (need ~${need})...`);
  const seen = new Set();
  const results = [];
  const targetPool = need * 2;

  for (const country of COUNTRIES) {
    if (results.length >= targetPool) break;
    for (const term of GAME_TERMS) {
      if (results.length >= targetPool) break;
      const items = await itunesSearch(term, country, 200);
      for (const item of items) {
        if (item.genre !== 'Games') continue;
        if (!seen.has(item.id)) {
          seen.add(item.id);
          results.push(item);
        }
      }
      console.log(`  [${country}/${term}] total=${results.length}/${targetPool}`);
      await sleep(2200);
    }
  }
  console.log(`  ↳ Got ${results.length} generic games`);
  return results;
}

// ==================== PREVIEW ====================
async function makePreview(manifestSubset, folder, outFile) {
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
    const output = createWriteStream('glassora_30000.zip');
    const archive = archiver('zip', { zlib: { level: 5 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(OUT_DIR, false);
    if (hasManifest) archive.file('manifest.json', { name: 'manifest.json' });
    archive.finalize();
  });
  const st = await fs.stat('glassora_30000.zip');
  console.log(`✅ ZIP ready: ${(st.size/1024/1024).toFixed(1)} MB`);
}

// ==================== MAIN ====================
async function main() {
  const ext = FORMAT === 'png' ? 'png' : 'webp';
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(path.join(OUT_DIR, FOLDER_SYS), { recursive: true });
  await fs.mkdir(path.join(OUT_DIR, FOLDER_STORE), { recursive: true });
  await fs.mkdir(path.join(OUT_DIR, FOLDER_GAMES), { recursive: true });

  console.log(`🎯 Apps: ${APP_TARGET} | Games: ${GAME_TARGET} | Out: ${OUT_SIZE}px ${FORMAT.toUpperCase()}`);

  await initSimpleIcons();
  await initLocalLogos();

  const manifest = [];
  const appManifest = [];
  const gameManifest = [];
  const sysManifest = [];

  // ============ 1) System apps ============
  const sysItems = await fetchSystemApps();
  const sysDone = await processFolder(sysItems, FOLDER_SYS, 50, ext, sysManifest);
  manifest.push(...sysManifest);

  // ============ 2) Famous apps ============
  const famousApps = await fetchFamousApps();
  const famousAppDone = await processFolder(famousApps, FOLDER_STORE, APP_TARGET, ext, appManifest);

  // ============ 3) Generic apps to fill ============
  if (famousAppDone < APP_TARGET) {
    const need = APP_TARGET - famousAppDone;
    const genericApps = await fetchGenericApps(need);
    await processFolder(genericApps, FOLDER_STORE, need, ext, appManifest);
  }
  manifest.push(...appManifest);

  // ============ 4) Famous games ============
  const famousGames = await fetchFamousGames();
  const famousGameDone = await processFolder(famousGames, FOLDER_GAMES, GAME_TARGET, ext, gameManifest);

  // ============ 5) Generic games to fill ============
  if (famousGameDone < GAME_TARGET) {
    const need = GAME_TARGET - famousGameDone;
    const genericGames = await fetchGenericGames(need);
    await processFolder(genericGames, FOLDER_GAMES, need, ext, gameManifest);
  }
  manifest.push(...gameManifest);

  // ============ Manifest ============
  await fs.writeFile('manifest.json', JSON.stringify({
    generatedAt: new Date().toISOString(),
    engine: 'Glassora v9',
    counts: { system: sysManifest.length, store: appManifest.length, games: gameManifest.length, total: manifest.length },
    items: manifest
  }, null, 2));

  // ============ Previews ============
  await makePreview(sysManifest, FOLDER_SYS, 'preview_system.jpg');
  await makePreview(appManifest, FOLDER_STORE, 'preview_store.jpg');
  await makePreview(gameManifest, FOLDER_GAMES, 'preview_games.jpg');

  // ============ ZIP ============
  await makeZip();

  console.log(`\n🎉 DONE: system=${sysManifest.length} + store=${appManifest.length} + games=${gameManifest.length} = ${manifest.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
