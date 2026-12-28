import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

/* ============================================================
   الإعدادات
   ============================================================ */
const APP_TARGET  = parseInt(process.env.APP_TARGET  || '100', 10);
const GAME_TARGET = parseInt(process.env.GAME_TARGET || '100', 10);
const OUT_SIZE    = parseInt(process.env.OUT_SIZE    || '1024', 10);
const FORMAT      = (process.env.FORMAT || 'png').toLowerCase();
const QUALITY     = parseInt(process.env.QUALITY     || '90', 10);
const OUT_DIR     = 'output';
const LIB_DIR     = 'logos-apps';
const S           = 1024;   // دقة محرك الزجاج
const G           = 768;    // دقة معالجة الشعار

/* ============================================================
   الكلمات المفتاحية والبلدان
   ============================================================ */
const GAME_TERMS = [
  'game','rpg','puzzle','racing','shooter','action','strategy','casual',
  'adventure','simulation','arcade','board game','card game','sports game',
  'minecraft','roblox','pubg','pokemon','call of duty','genshin impact',
  'angry birds','need for speed','royal match','among us','clash',
  'brawl stars','free fire','fortnite','asphalt','subway surfers',
  'candy crush','solo leveling','grid autosport','monopoly','chess'
];

const APP_TERMS = [
  'app','social','photo','video','music','chat','messenger','bank',
  'shopping','weather','maps','travel','fitness','health','food','education',
  'book','news','productivity','business','finance','crypto','dating',
  'camera','editor','pdf','notes','calendar','browser','vpn','security',
  'cleaner','launcher','keyboard','wallpaper','podcast','translator',
  'delivery','wallet','scanner','file manager','password manager',
  'habit tracker','budget','invoice','flashcards','streaming','radio'
];

const COUNTRIES = ['us','gb','ca','au','de','fr','jp','kr','br','in','es','it'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ============================================================
   دوال مساعدة
   ============================================================ */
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
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = Math.floor(Math.random() * 7);
  }
  nctx.putImageData(img, 0, 0);
  return nc;
}
const noiseCanvas = createFrostNoise();

async function fileExists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

function normalize(s) {
  return s.toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\+/g, 'plus')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function nameCandidates(name) {
  const raw = name.toLowerCase();
  const set = new Set();
  set.add(normalize(raw));
  const main = raw.split(/[:|\-–—(\[]/)[0];
  set.add(normalize(main));
  const noSuffix = main.replace(/\b(app|apps|pro|lite|free|mobile|official|edition|hd|4k|premium|plus|the|online|store)\b/g, ' ');
  set.add(normalize(noSuffix));
  const words = noSuffix.trim().split(/\s+/).filter(Boolean);
  if (words[0]) set.add(normalize(words[0]));
  if (words[0] && words[1]) set.add(normalize(words[0] + words[1]));
  return [...set].filter(s => s.length >= 2);
}

/* ============================================================
   تحميل مكتبات الشعارات
   ============================================================ */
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
    console.log(`📚 Simple Icons loaded: ${count}`);
  } catch (e) {
    console.log('⚠️ simple-icons load failed:', e.message);
  }
}

const localLogos = new Map();
async function walkSvgs(dir) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await walkSvgs(full);
    else if (e.isFile() && e.name.toLowerCase().endsWith('.svg')) {
      const slug = normalize(e.name.replace(/\.svg$/i, ''));
      if (slug.length >= 2 && !localLogos.has(slug)) localLogos.set(slug, full);
    }
  }
}
async function initLocalLogos() {
  await walkSvgs(LIB_DIR);
  console.log(`📚 logos-apps indexed: ${localLogos.size}`);
}

/* ============================================================
   تحويل SVG إلى Canvas بواسطة sharp
   ============================================================ */
async function svgStringToCanvas(svg) {
  const cleaned = svg.replace(/<rect[^>]*(width="100%"|width="24"|viewBox)[^>]*>/gi, '');
  const png = await sharp(Buffer.from(cleaned), { density: 300 })
    .resize(G, G, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const img = await loadImage(png);
  const c = createCanvas(G, G);
  c.getContext('2d').drawImage(img, 0, 0, G, G);
  return c;
}

/* ============================================================
   تنظيف القناع: إزالة النقاط المعزولة والمكونات الصغيرة
   ============================================================ */
function cleanMask(mask, W, H) {
  // 1) إزالة البكسلات المعزولة تماماً (بدون جيران)
  const pass1 = new Float32Array(mask);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (mask[i] < 0.25) continue;
      let nb = 0;
      if (mask[i - 1] > 0.25) nb++;
      if (mask[i + 1] > 0.25) nb++;
      if (mask[i - W] > 0.25) nb++;
      if (mask[i + W] > 0.25) nb++;
      if (nb === 0) pass1[i] = 0;
    }
  }

  // 2) إزالة المكونات المتصلة الصغيرة (< 25 بكسل)
  const visited = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const comp = new Int32Array(W * H);
  const comps = [];

  let compId = 0;
  for (let i = 0; i < W * H; i++) {
    if (pass1[i] > 0.25 && !visited[i]) {
      let sp = 0;
      const pixels = [];
      stack[sp++] = i;
      visited[i] = 1;
      while (sp > 0) {
        const cur = stack[--sp];
        pixels.push(cur);
        comp[cur] = compId;
        const x = cur % W, y = (cur / W) | 0;
        if (x > 0 && !visited[cur - 1] && pass1[cur - 1] > 0.25) { visited[cur - 1] = 1; stack[sp++] = cur - 1; }
        if (x < W - 1 && !visited[cur + 1] && pass1[cur + 1] > 0.25) { visited[cur + 1] = 1; stack[sp++] = cur + 1; }
        if (y > 0 && !visited[cur - W] && pass1[cur - W] > 0.25) { visited[cur - W] = 1; stack[sp++] = cur - W; }
        if (y < H - 1 && !visited[cur + W] && pass1[cur + W] > 0.25) { visited[cur + W] = 1; stack[sp++] = cur + W; }
      }
      comps.push({ id: compId, size: pixels.length, pixels });
      compId++;
    }
  }

  const MIN_COMP_SIZE = 25;
  const result = new Float32Array(mask.length);
  let totalKept = 0;
  let largestKept = 0;
  let keptCount = 0;

  for (const c of comps) {
    if (c.size >= MIN_COMP_SIZE) {
      for (const px of c.pixels) result[px] = mask[px];
      totalKept += c.size;
      keptCount++;
      if (c.size > largestKept) largestKept = c.size;
    }
  }

  return { cleaned: result, totalKept, largestKept, keptCount, totalComps: comps.length };
}

/* ============================================================
   استخراج قناع من أي صورة (شفافة أو بخلفية موحدة أو معقدة)
   ============================================================ */
function extractMask(srcCanvas, fromStoreIcon) {
  const W = srcCanvas.width, H = srcCanvas.height;
  const d = srcCanvas.getContext('2d').getImageData(0, 0, W, H).data;

  // هل الصورة شفافة؟
  let trans = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 60) trans++;
  const hasAlpha = trans > W * H * 0.02;

  const mask = new Float32Array(W * H);

  if (hasAlpha) {
    for (let i = 0; i < W * H; i++) {
      const a = d[i * 4 + 3] / 255;
      mask[i] = a > 0.06 ? Math.min(1, a * 1.15) : 0;
    }
  } else {
    // متوسط لون الحدود
    const avg = [0, 0, 0];
    let cnt = 0;
    const cs = Math.max(8, Math.floor(W * 0.03));
    const take = (x, y) => {
      const i = (y * W + x) * 4;
      avg[0] += d[i]; avg[1] += d[i + 1]; avg[2] += d[i + 2];
      cnt++;
    };
    for (let k = 0; k < cs; k += 2) {
      for (let t = 0; t < cs; t += 2) {
        take(t, k); take(W - 1 - t, k);
        take(t, H - 1 - k); take(W - 1 - t, H - 1 - k);
      }
    }
    avg[0] /= cnt; avg[1] /= cnt; avg[2] /= cnt;

    // قياس تشتت الخلفية
    let spread = 0, sc = 0;
    for (let k = 0; k < cs; k += 2) {
      for (let t = 0; t < cs; t += 2) {
        for (const [x, y] of [[t, k], [W - 1 - t, k], [t, H - 1 - k], [W - 1 - t, H - 1 - k]]) {
          const i = (y * W + x) * 4;
          spread += Math.abs(d[i] - avg[0]) + Math.abs(d[i + 1] - avg[1]) + Math.abs(d[i + 2] - avg[2]);
          sc++;
        }
      }
    }
    spread /= sc;

    if (spread < 55) {
      // خلفية موحّدة: استخراج بالفرق اللوني + الإضاءة
      const bgL = 0.299 * avg[0] + 0.587 * avg[1] + 0.114 * avg[2];
      for (let i = 0; i < W * H; i++) {
        const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
        const dist = Math.hypot(r - avg[0], g - avg[1], b - avg[2]);
        const L = 0.299 * r + 0.587 * g + 0.114 * b;
        const lumDiff = Math.abs(L - bgL);
        const score = Math.max((dist - 30) / 95, (lumDiff - 22) / 85);
        mask[i] = Math.max(0, Math.min(1, score));
      }
    } else {
      // خلفية معقدة/متدرجة: استخراج العناصر الفاتحة/البارزة عبر التباين المحلي
      const small = createCanvas(32, 32);
      small.getContext('2d').drawImage(srcCanvas, 0, 0, 32, 32);
      const blurred = createCanvas(W, H);
      const bctx = blurred.getContext('2d');
      bctx.imageSmoothingEnabled = true;
      bctx.drawImage(small, 0, 0, W, H);
      const bd = bctx.getImageData(0, 0, W, H).data;

      for (let i = 0; i < W * H; i++) {
        const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
        const L = 0.299 * r + 0.587 * g + 0.114 * b;
        const bL = 0.299 * bd[i * 4] + 0.587 * bd[i * 4 + 1] + 0.114 * bd[i * 4 + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const sat = mx > 0 ? (mx - mn) / mx : 0;
        const score = Math.max(
          (L - 140) / 95,
          (L - bL - 18) / 75,
          (sat - 0.42) * 1.1
        );
        mask[i] = Math.max(0, Math.min(1, score));
      }
    }
  }

  // تنظيف القناع
  const { cleaned, totalKept, largestKept, keptCount } = cleanMask(mask, W, H);

  const ratio = totalKept / (W * H);
  if (ratio < 0.012 || ratio > 0.78) return null;

  // رفض الأشكال الصلبة عديمة التفاصيل (دائرة/مربع أبيض) عند الاستخراج من أيقونة المتجر
  if (fromStoreIcon) {
    let minX = W, minY = H, maxX = -1, maxY = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (cleaned[y * W + x] > 0.16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    const boxFill = totalKept / (bw * bh);

    // فحص الثقوب الداخلية (مثل ثقب Roblox أو وجه Minecraft)
    const bgVisited = new Uint8Array(W * H);
    const bgStack = new Int32Array(W * H);
    let sp = 0;
    for (let x = 0; x < W; x++) {
      for (const y of [0, H - 1]) {
        const i = y * W + x;
        if (cleaned[i] <= 0.16 && !bgVisited[i]) { bgVisited[i] = 1; bgStack[sp++] = i; }
      }
    }
    for (let y = 0; y < H; y++) {
      for (const x of [0, W - 1]) {
        const i = y * W + x;
        if (cleaned[i] <= 0.16 && !bgVisited[i]) { bgVisited[i] = 1; bgStack[sp++] = i; }
      }
    }
    while (sp > 0) {
      const cur = bgStack[--sp];
      const x = cur % W, y = (cur / W) | 0;
      if (x > 0 && !bgVisited[cur - 1] && cleaned[cur - 1] <= 0.16) { bgVisited[cur - 1] = 1; bgStack[sp++] = cur - 1; }
      if (x < W - 1 && !bgVisited[cur + 1] && cleaned[cur + 1] <= 0.16) { bgVisited[cur + 1] = 1; bgStack[sp++] = cur + 1; }
      if (y > 0 && !bgVisited[cur - W] && cleaned[cur - W] <= 0.16) { bgVisited[cur - W] = 1; bgStack[sp++] = cur - W; }
      if (y < H - 1 && !bgVisited[cur + W] && cleaned[cur + W] <= 0.16) { bgVisited[cur + W] = 1; bgStack[sp++] = cur + W; }
    }
    let internalHoles = 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = y * W + x;
        if (cleaned[i] <= 0.16 && !bgVisited[i]) internalHoles++;
      }
    }

    // رفض الكتل الصلبة (دائرة بيضاء مملوءة أو مربع مملوء بلا تفاصيل)
    if (boxFill > 0.70 && internalHoles < 20 && keptCount <= 2) return null;
  }

  // رفض إذا كان الشعار مشتتاً جداً
  if (largestKept / totalKept < 0.28) return null;

  return { mask: cleaned, W, H };
}

/* ============================================================
   تحويل القناع إلى شعار فضي (نفس ألوان Glassora المعتمدة)
   ============================================================ */
function makeSilverCanvas(maskData) {
  const { mask, W, H } = maskData;

  const mCanvas = createCanvas(W, H);
  const mctx = mCanvas.getContext('2d');
  const mid = mctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const a = Math.max(0, Math.min(1, (mask[i] - 0.08) / 0.82));
    mid.data[i * 4] = 255;
    mid.data[i * 4 + 1] = 255;
    mid.data[i * 4 + 2] = 255;
    mid.data[i * 4 + 3] = Math.round(a * 255);
  }
  mctx.putImageData(mid, 0, 0);

  const out = createCanvas(W, H);
  const octx = out.getContext('2d');
  octx.drawImage(mCanvas, 0, 0);
  octx.globalCompositeOperation = 'source-in';

  const grad = octx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.00, '#ffffff');
  grad.addColorStop(0.32, '#f9f9fd');
  grad.addColorStop(0.68, '#e6e5ee');
  grad.addColorStop(1.00, '#cac9d4');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, W, H);

  octx.globalCompositeOperation = 'source-atop';
  const puff = octx.createLinearGradient(0, 0, 0, H);
  puff.addColorStop(0.00, 'rgba(255,255,255,0.72)');
  puff.addColorStop(0.28, 'rgba(255,255,255,0.12)');
  puff.addColorStop(0.68, 'rgba(0,0,0,0)');
  puff.addColorStop(1.00, 'rgba(20,16,28,0.10)');
  octx.fillStyle = puff;
  octx.fillRect(0, 0, W, H);

  return trimCanvasToContent(out);
}

function trimCanvasToContent(canvas) {
  const W = canvas.width, H = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  let minX = W, minY = H, maxX = -1, maxY = -1;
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
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const out = createCanvas(w, h);
  out.getContext('2d').drawImage(canvas, minX, minY, w, h, 0, 0, w, h);
  return out;
}

/* ============================================================
   فحص جودة نهائي للشعار
   ============================================================ */
function checkFinalQuality(canvas) {
  const size = 200;
  const small = createCanvas(size, size);
  small.getContext('2d').drawImage(canvas, 0, 0, size, size);
  const d = small.getContext('2d').getImageData(0, 0, size, size).data;

  const visited = new Uint8Array(size * size);
  const stack = new Int32Array(size * size);
  const sizes = [];

  for (let i = 0; i < size * size; i++) {
    if (d[i * 4 + 3] > 80 && !visited[i]) {
      let sp = 0, cnt = 0;
      stack[sp++] = i;
      visited[i] = 1;
      while (sp > 0) {
        const cur = stack[--sp];
        cnt++;
        const x = cur % size, y = (cur / size) | 0;
        if (x > 0 && !visited[cur - 1] && d[(cur - 1) * 4 + 3] > 80) { visited[cur - 1] = 1; stack[sp++] = cur - 1; }
        if (x < size - 1 && !visited[cur + 1] && d[(cur + 1) * 4 + 3] > 80) { visited[cur + 1] = 1; stack[sp++] = cur + 1; }
        if (y > 0 && !visited[cur - size] && d[(cur - size) * 4 + 3] > 80) { visited[cur - size] = 1; stack[sp++] = cur - size; }
        if (y < size - 1 && !visited[cur + size] && d[(cur + size) * 4 + 3] > 80) { visited[cur + size] = 1; stack[sp++] = cur + size; }
      }
      sizes.push(cnt);
    }
  }

  sizes.sort((a, b) => b - a);
  const total = sizes.reduce((a, b) => a + b, 0);
  const largest = sizes[0] || 0;

  if (total < 400) return { ok: false, reason: 'sparse' };
  if (largest / total < 0.25) return { ok: false, reason: 'scattered' };

  const tinyComps = sizes.slice(1).filter(s => s < 6).length;
  if (tinyComps > 8) return { ok: false, reason: 'speckles' };

  return { ok: true };
}

/* ============================================================
   بصمة إدراكية لمنع تكرار الشعارات
   ============================================================ */
function aHash(canvas) {
  const s = createCanvas(24, 24);
  const c = s.getContext('2d');
  c.drawImage(canvas, 0, 0, 24, 24);
  const d = c.getImageData(0, 0, 24, 24).data;
  const vals = new Array(24 * 24);
  let sum = 0;
  for (let i = 0; i < vals.length; i++) {
    const v = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) * (d[i * 4 + 3] / 255);
    vals[i] = v;
    sum += v;
  }
  const avg = sum / vals.length;
  let bits = 0n;
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] > avg) bits |= (1n << BigInt(i));
  }
  return bits;
}

/* ============================================================
   الحصول على شعار فضي من جميع المصادر
   ============================================================ */
async function getSilverLogo(app) {
  const cands = nameCandidates(app.name);

  // 1) Simple Icons
  for (const c of cands) {
    if (simpleMap.has(c)) {
      try {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(c)}"/></svg>`;
        const raw = await svgStringToCanvas(svg);
        const maskData = extractMask(raw, false);
        if (maskData) {
          const silver = makeSilverCanvas(maskData);
          const q = checkFinalQuality(silver);
          if (q.ok) return { canvas: silver, source: 'simple' };
        }
      } catch {}
    }
  }

  // 2) logos-apps
  for (const c of cands) {
    if (localLogos.has(c)) {
      try {
        const buf = await fs.readFile(localLogos.get(c));
        const raw = await svgStringToCanvas(buf.toString('utf8'));
        const maskData = extractMask(raw, false);
        if (maskData) {
          const silver = makeSilverCanvas(maskData);
          const q = checkFinalQuality(silver);
          if (q.ok) return { canvas: silver, source: 'local' };
        }
      } catch {}
    }
  }

  // 3) Simple Icons CDN
  for (const c of cands.slice(0, 2)) {
    try {
      const res = await fetch(`https://cdn.simpleicons.org/${c}/ffffff`, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const svg = await res.text();
        if (svg.includes('<svg')) {
          const raw = await svgStringToCanvas(svg);
          const maskData = extractMask(raw, false);
          if (maskData) {
            const silver = makeSilverCanvas(maskData);
            const q = checkFinalQuality(silver);
            if (q.ok) return { canvas: silver, source: 'cdn' };
          }
        }
      }
    } catch {}
  }

  // 4) استخراج ذكي من أيقونة المتجر الرسمية
  try {
    const res = await fetch(app.iconUrl, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      const img = await loadImage(buf);
      const c = createCanvas(G, G);
      const ctx = c.getContext('2d');
      const side = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, G, G);
      const maskData = extractMask(c, true);
      if (maskData) {
        const silver = makeSilverCanvas(maskData);
        const q = checkFinalQuality(silver);
        if (q.ok) return { canvas: silver, source: 'extract' };
      }
    }
  } catch {}

  return null;
}

/* ============================================================
   محرك الزجاج المعتمد (Subtle Clear Glass - Less Gray)
   ============================================================ */
let BASE_GLASS = null;

function buildBaseGlass() {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const cx = S / 2, cy = S / 2, a = 460, b = 460, n = 5;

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

  const topMist = ctx.createLinearGradient(cx, cy - b, cx, cy + b * 0.16);
  topMist.addColorStop(0.00, 'rgba(255,255,255,0.16)');
  topMist.addColorStop(0.36, 'rgba(255,255,255,0.04)');
  topMist.addColorStop(1.00, 'rgba(255,255,255,0)');
  ctx.fillStyle = topMist;
  ctx.fillRect(0, 0, S, S);

  const botShade = ctx.createLinearGradient(cx, cy + b * 0.50, cx, cy + b);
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
  const groove = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  groove.addColorStop(0.00, 'rgba(0,0,0,0.03)');
  groove.addColorStop(0.45, 'rgba(0,0,0,0.10)');
  groove.addColorStop(1.00, 'rgba(0,0,0,0.18)');
  ctx.strokeStyle = groove;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a - 20, b - 20, n);
  const innerLight = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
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
  const outerRim = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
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
    ctx.shadowColor = 'rgba(0,0,0,0.36)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    ctx.drawImage(logoCanvas, gx, gy, gw, gh);
    ctx.restore();

    // تسميك طفيف للشعارات النصية
    if (aspect > 1.55) {
      const d = Math.max(1, Math.round(S * 0.0018));
      const offsets = [[-d, 0], [d, 0], [0, -d], [0, d], [-d, -d], [d, d], [-d, d], [d, -d]];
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

/* ============================================================
   جلب التطبيقات والألعاب من iTunes
   ============================================================ */
function pickIconUrl(a) {
  const base = a.artworkUrl512 || a.artworkUrl100;
  if (!base) return null;
  return base.replace(/512x512bb/, '1024x1024bb').replace(/100x100bb/, '1024x1024bb');
}

async function fetchPools(appNeed, gameNeed) {
  const apps = new Map(), games = new Map();
  const appPoolTarget = appNeed * 3;
  const gamePoolTarget = gameNeed * 3;
  let calls = 0;
  const MAX_CALLS = 28;

  async function query(term, country) {
    if (calls >= MAX_CALLS) return;
    calls++;
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=200`;
      const res = await fetch(url);
      if (res.status === 429) {
        console.log('⏸ rate limit, waiting 45s...');
        await sleep(45000);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      for (const a of (data.results || [])) {
        const key = a.bundleId || String(a.trackId);
        const iconUrl = pickIconUrl(a);
        if (!iconUrl) continue;
        const item = {
          id: String(a.trackId),
          bundleId: a.bundleId || '',
          name: a.trackName || '',
          genre: a.primaryGenreName || 'Utilities',
          iconUrl
        };
        if (item.genre === 'Games') {
          if (!games.has(key) && games.size < gamePoolTarget) games.set(key, item);
        } else {
          if (!apps.has(key) && apps.size < appPoolTarget) apps.set(key, item);
        }
      }
      console.log(`  [${calls}] ${country}/${term} → apps=${apps.size}, games=${games.size}`);
    } catch (e) {
      console.log('fetch err:', e.message);
    }
    await sleep(3200);
  }

  // جلب الألعاب أولاً ثم التطبيقات
  for (const country of COUNTRIES) {
    if (games.size >= gamePoolTarget && apps.size >= appPoolTarget) break;
    if (games.size < gamePoolTarget) {
      for (const term of GAME_TERMS) {
        if (games.size >= gamePoolTarget || calls >= MAX_CALLS) break;
        await query(term, country);
      }
    }
    if (apps.size < appPoolTarget) {
      for (const term of APP_TERMS) {
        if (apps.size >= appPoolTarget || calls >= MAX_CALLS) break;
        await query(term, country);
      }
    }
  }

  return { apps: [...apps.values()], games: [...games.values()] };
}

/* ============================================================
   المعالجة الفعلية (بالتسلسل لضمان عدم التكرار)
   ============================================================ */
const seenNames = new Set();
const seenHashes = new Set();

async function processCategory(pool, target, prefix) {
  const manifest = [];
  let done = 0;
  let skipped = { dupName: 0, dupHash: 0, noLogo: 0, quality: 0 };

  for (const item of pool) {
    if (done >= target) break;

    const nameKey = normalize(item.name.split(/[:|\-–—(\[]/)[0]);
    if (nameKey && seenNames.has(nameKey)) { skipped.dupName++; continue; }

    const logo = await getSilverLogo(item);
    if (!logo) { skipped.noLogo++; continue; }

    const hash = aHash(logo.canvas);
    if (seenHashes.has(hash)) { skipped.dupHash++; continue; }

    if (nameKey) seenNames.add(nameKey);
    seenHashes.add(hash);

    const safeId = String(item.id).replace(/[^\w.-]/g, '_');
    const ext = FORMAT === 'png' ? 'png' : 'webp';
    const outFile = `${prefix}_${safeId}.${ext}`;
    const outPath = path.join(OUT_DIR, outFile);

    const canvas = renderGlassify(logo.canvas);
    const buf = FORMAT === 'png'
      ? canvas.toBuffer('image/png')
      : canvas.toBuffer('image/webp', QUALITY);
    await fs.writeFile(outPath, buf);

    manifest.push({
      type: prefix,
      id: item.id,
      bundleId: item.bundleId,
      name: item.name,
      genre: item.genre,
      source: logo.source,
      file: outFile
    });

    done++;
    console.log(`  ✓ [${prefix}] ${done}/${target} — ${item.name} (${logo.source})`);
  }

  console.log(`✅ [${prefix}] تم: ${done}/${target} | تخطي: dupName=${skipped.dupName}, dupHash=${skipped.dupHash}, noLogo=${skipped.noLogo}`);
  return { done, manifest };
}

/* ============================================================
   إنشاء صور المعاينة
   ============================================================ */
async function makePreview(manifestList, outFile) {
  const files = manifestList.map(m => m.file);
  if (!files.length) return;

  const cols = 10, cell = 140;
  const rows = Math.ceil(files.length / cols);
  const canvas = createCanvas(cols * cell, rows * cell);
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0, '#1a0b3d');
  bg.addColorStop(0.5, '#132b6b');
  bg.addColorStop(1, '#071133');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const glow = ctx.createRadialGradient(
    canvas.width * 0.3, canvas.height * 0.7, 10,
    canvas.width * 0.3, canvas.height * 0.7, canvas.width * 0.7
  );
  glow.addColorStop(0, 'rgba(56,139,253,0.55)');
  glow.addColorStop(1, 'rgba(56,139,253,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < files.length && i < 100; i++) {
    try {
      const img = await loadImage(path.join(OUT_DIR, files[i]));
      ctx.drawImage(img, (i % cols) * cell + 10, Math.floor(i / cols) * cell + 10, cell - 20, cell - 20);
    } catch {}
  }

  await fs.writeFile(outFile, canvas.toBuffer('image/jpeg', 88));
  console.log(`✅ ${outFile} created`);
}

/* ============================================================
   إنشاء ZIP (بدون await داخل Promise!)
   ============================================================ */
async function makeZip() {
  const hasAppsPreview = await fileExists('preview_apps.jpg');
  const hasGamesPreview = await fileExists('preview_games.jpg');
  const hasManifest = await fileExists('manifest.json');

  await new Promise((resolve, reject) => {
    const output = createWriteStream('glassora_icons.zip');
    const archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);

    archive.directory(OUT_DIR, false);
    if (hasManifest) archive.file('manifest.json', { name: 'manifest.json' });
    if (hasAppsPreview) archive.file('preview_apps.jpg', { name: 'preview_apps.jpg' });
    if (hasGamesPreview) archive.file('preview_games.jpg', { name: 'preview_games.jpg' });

    archive.finalize();
  });

  const st = await fs.stat('glassora_icons.zip');
  console.log(`✅ ZIP ready: ${(st.size / 1024 / 1024).toFixed(1)} MB`);
}

/* ============================================================
   التشغيل الرئيسي
   ============================================================ */
async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  console.log(`🎯 Apps: ${APP_TARGET} | Games: ${GAME_TARGET} | Out: ${OUT_SIZE}px ${FORMAT.toUpperCase()}`);

  await initSimpleIcons();
  await initLocalLogos();

  console.log('\n📥 Fetching pools from iTunes...');
  const { apps, games } = await fetchPools(APP_TARGET, GAME_TARGET);
  console.log(`✅ Pool ready: apps=${apps.length}, games=${games.length}`);

  console.log(`\n🎮 Processing ${GAME_TARGET} games...`);
  const gameRes = await processCategory(games, GAME_TARGET, 'game');

  console.log(`\n📱 Processing ${APP_TARGET} apps...`);
  const appRes = await processCategory(apps, APP_TARGET, 'app');

  const manifest = {
    generatedAt: new Date().toISOString(),
    engine: 'Glassora Subtle Clear Glass v8',
    counts: {
      apps: appRes.done,
      games: gameRes.done,
      total: appRes.done + gameRes.done
    },
    items: [...gameRes.manifest, ...appRes.manifest]
  };
  await fs.writeFile('manifest.json', JSON.stringify(manifest, null, 2));

  await makePreview(gameRes.manifest, 'preview_games.jpg');
  await makePreview(appRes.manifest, 'preview_apps.jpg');
  await makeZip();

  console.log(`\n🎉 FINAL: apps=${appRes.done}/${APP_TARGET}, games=${gameRes.done}/${GAME_TARGET}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
