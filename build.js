import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

const TARGET   = parseInt(process.env.TARGET   || '30000', 10);
const FETCH_MULT = parseFloat(process.env.FETCH_MULT || '2.2');
const OUT_SIZE = parseInt(process.env.OUT_SIZE || '512', 10);
const FORMAT   = (process.env.FORMAT || 'webp').toLowerCase();
const QUALITY  = parseInt(process.env.QUALITY  || '85', 10);
const OUT_DIR  = 'output';
const LIB_DIR  = 'logos-apps';
const S        = 1024;
const G        = 768;

const TERMS = ['app','game','music','photo','video','chat','social','bank','shop',
  'news','weather','map','travel','fitness','health','food','sport','education',
  'book','movie','tv','radio','tool','utility','productivity','business','finance',
  'crypto','dating','messenger','camera','editor','pdf','note','calendar','task',
  'browser','vpn','security','cleaner','launcher','keyboard','widget','theme',
  'wallpaper','sound','stream','podcast','ebook','translator','dictionary',
  'learning','language','math','kids','puzzle','action','racing','card','board',
  'strategy','rpg','casual','arcade','shooter','adventure','simulation','trivia',
  'chess','car','football','basketball','piano','guitar','cooking','recipe','diet',
  'sleep','meditation','yoga','run','delivery','ride','wallet','scanner','notes','alarm',
  'video editor','photo editor','music player','news reader','qr scanner','file manager',
  'password manager','habit tracker','budget','invoice','language learning','flashcards'];

const COUNTRIES = ['us','gb','ca','au','de','fr','it','es','nl','be','ch','at',
  'se','no','dk','fi','pl','ru','tr','ua','in','id','th','vn','my','ph','sg',
  'jp','kr','hk','tw','br','mx','ar','cl','co','pe','eg','sa','ae','il','za',
  'ng','ke','ma','ro','cz','gr','pt','hu','bg','hr','sk','si','lt','lv','ee'];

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

/* ===== Simple Icons ===== */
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

/* ===== logos-apps ===== */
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

/* ===== تحويل SVG إلى Canvas بدقة عالية ===== */
async function svgStringToCanvas(svg) {
  const cleaned = svg.replace(/<rect[^>]*(width="100%"|width="24"|viewBox)[^>]*>/gi, '');
  const png = await sharp(Buffer.from(cleaned), { density: 300 })
    .resize(G, G, { fit: 'contain', background: { r:0,g:0,b:0,alpha:0 } })
    .png().toBuffer();
  const img = await loadImage(png);
  const c = createCanvas(G, G);
  c.getContext('2d').drawImage(img, 0, 0, G, G);
  return c;
}

/* ===== استخراج ناعم Soft Matte ===== */
function makeSilverFromMask(srcCanvas, opts = {}) {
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
    // متوسط لون الحواف
    const avg = [0,0,0]; let cnt = 0;
    const cs = Math.max(8, Math.floor(W * 0.03));
    const take = (x,y) => { const i=(y*W+x)*4; avg[0]+=d[i]; avg[1]+=d[i+1]; avg[2]+=d[i+2]; cnt++; };
    for (let k=0;k<cs;k+=2) for (let t=0;t<cs;t+=2) {
      take(t,k); take(W-1-t,k); take(t,H-1-k); take(W-1-t,H-1-k);
    }
    avg[0]/=cnt; avg[1]/=cnt; avg[2]/=cnt;

    // قياس تشتت الخلفية
    let spread = 0, sc = 0;
    for (let k=0;k<cs;k+=2) for (let t=0;t<cs;t+=2) {
      for (const [x,y] of [[t,k],[W-1-t,k],[t,H-1-k],[W-1-t,H-1-k]]) {
        const i=(y*W+x)*4;
        spread += Math.abs(d[i]-avg[0]) + Math.abs(d[i+1]-avg[1]) + Math.abs(d[i+2]-avg[2]);
        sc++;
      }
    }
    spread /= sc;

    if (spread < 55) {
      // خلفية موحّدة: استخراج ناعم بالفرق اللوني + الإضاءة
      const bgL = 0.299*avg[0] + 0.587*avg[1] + 0.114*avg[2];
      for (let i = 0; i < W * H; i++) {
        const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
        const dist = Math.hypot(r-avg[0], g-avg[1], b-avg[2]);
        const L = 0.299*r + 0.587*g + 0.114*b;
        const lumDiff = Math.abs(L - bgL);
        const score = Math.max((dist - 30) / 95, (lumDiff - 22) / 85);
        mask[i] = Math.max(0, Math.min(1, score));
      }
    } else {
      // خلفية معقدة (ألعاب/رسومات): استخراج التفاصيل الفاتحة/البارزة عبر التباين المحلي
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

  // إحصاءات
  let sum = 0;
  for (let i = 0; i < W * H; i++) sum += mask[i];
  const ratio = sum / (W * H);
  if (ratio < 0.012 || ratio > 0.80) return null;

  // Bounding box
  let minX=W, minY=H, maxX=-1, maxY=-1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (mask[y*W+x] > 0.16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;

  const bw = maxX - minX + 1, bh = maxY - minY + 1;
  const boxFill = sum / (bw * bh);
  if (opts.rejectSolid && boxFill > 0.80) return null;

  // بناء القناع الأبيض الناعم
  const mCanvas = createCanvas(W, H);
  const mctx = mCanvas.getContext('2d');
  const mid = mctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const a = Math.max(0, Math.min(1, (mask[i] - 0.08) / 0.82));
    mid.data[i*4] = 255;
    mid.data[i*4+1] = 255;
    mid.data[i*4+2] = 255;
    mid.data[i*4+3] = Math.round(a * 255);
  }
  mctx.putImageData(mid, 0, 0);

  // تدرج فضي + Puff مثل HTML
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
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(W - 1, maxX + pad);
  maxY = Math.min(H - 1, maxY + pad);
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const out = createCanvas(w, h);
  out.getContext('2d').drawImage(canvas, minX, minY, w, h, 0, 0, w, h);
  return out;
}

/* ===== بصمة إدراكية (24×24) ===== */
function aHash(canvas) {
  const s = createCanvas(24, 24);
  const c = s.getContext('2d');
  c.drawImage(canvas, 0, 0, 24, 24);
  const d = c.getImageData(0, 0, 24, 24).data;
  const vals = new Array(24 * 24);
  let sum = 0;
  for (let i = 0; i < vals.length; i++) {
    const v = (d[i*4]*0.299 + d[i*4+1]*0.587 + d[i*4+2]*0.114) * (d[i*4+3] / 255);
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

/* ===== الحصول على الشعار ===== */
async function getSilverLogo(app) {
  const cands = nameCandidates(app.name);

  // 1) Simple Icons
  for (const c of cands) {
    if (simpleMap.has(c)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="${simpleMap.get(c)}"/></svg>`;
      const raw = await svgStringToCanvas(svg);
      const silver = makeSilverFromMask(raw);
      if (silver) return { canvas: silver, source: 'simple' };
    }
  }

  // 2) logos-apps
  for (const c of cands) {
    if (localLogos.has(c)) {
      try {
        const buf = await fs.readFile(localLogos.get(c));
        const raw = await svgStringToCanvas(buf.toString('utf8'));
        const silver = makeSilverFromMask(raw);
        if (silver) return { canvas: silver, source: 'local' };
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
          const silver = makeSilverFromMask(raw);
          if (silver) return { canvas: silver, source: 'cdn' };
        }
      }
    } catch {}
  }

  // 4) استخراج ناعم من الأيقونة الأصلية (للألعاب والتطبيقات غير الموجودة في المكتبات)
  try {
    const res = await fetch(app.iconUrl, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      const img = await loadImage(buf);
      const c = createCanvas(G, G);
      const ctx = c.getContext('2d');
      const side = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, G, G);
      const silver = makeSilverFromMask(c, { rejectSolid: true });
      if (silver) return { canvas: silver, source: 'extract' };
    }
  } catch {}

  return null;
}

/* ===== محرك الزجاج المعتمد ===== */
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
  body.addColorStop(0.00,'rgba(235,233,244,0.18)');
  body.addColorStop(0.25,'rgba(205,202,216,0.11)');
  body.addColorStop(0.55,'rgba(175,172,188,0.07)');
  body.addColorStop(0.82,'rgba(155,152,168,0.09)');
  body.addColorStop(1.00,'rgba(225,223,236,0.15)');
  ctx.fillStyle=body; ctx.fillRect(0,0,S,S);

  const topMist = ctx.createLinearGradient(cx, cy-b, cx, cy+b*0.16);
  topMist.addColorStop(0.00,'rgba(255,255,255,0.14)');
  topMist.addColorStop(0.36,'rgba(255,255,255,0.035)');
  topMist.addColorStop(1.00,'rgba(255,255,255,0)');
  ctx.fillStyle=topMist; ctx.fillRect(0,0,S,S);

  const botShade = ctx.createLinearGradient(cx, cy+b*0.50, cx, cy+b);
  botShade.addColorStop(0.00,'rgba(20,16,28,0)');
  botShade.addColorStop(0.85,'rgba(20,16,28,0.025)');
  botShade.addColorStop(1.00,'rgba(255,255,255,0.12)');
  ctx.fillStyle=botShade; ctx.fillRect(0, cy+b*0.50, S, b*0.50);

  ctx.save();
  ctx.globalAlpha=0.40;
  for (let x=0;x<S;x+=256) for (let y=0;y<S;y+=256) ctx.drawImage(noiseCanvas, x, y);
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a-14, b-14, n);
  const groove = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  groove.addColorStop(0.00,'rgba(0,0,0,0.03)');
  groove.addColorStop(0.45,'rgba(0,0,0,0.08)');
  groove.addColorStop(1.00,'rgba(0,0,0,0.15)');
  ctx.strokeStyle=groove; ctx.lineWidth=7; ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a-20, b-20, n);
  const innerLight = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  innerLight.addColorStop(0.00,'rgba(255,255,255,0.62)');
  innerLight.addColorStop(0.32,'rgba(255,255,255,0.14)');
  innerLight.addColorStop(0.65,'rgba(255,255,255,0.03)');
  innerLight.addColorStop(1.00,'rgba(255,255,255,0.16)');
  ctx.strokeStyle=innerLight; ctx.lineWidth=4; ctx.stroke();
  ctx.restore();
  ctx.restore();

  superellipsePath(ctx, cx, cy, a-2, b-2, n);
  const outerRim = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  outerRim.addColorStop(0.00,'rgba(255,255,255,0.84)');
  outerRim.addColorStop(0.30,'rgba(248,246,255,0.40)');
  outerRim.addColorStop(0.65,'rgba(225,223,235,0.20)');
  outerRim.addColorStop(1.00,'rgba(255,255,255,0.48)');
  ctx.strokeStyle=outerRim; ctx.lineWidth=3.5; ctx.stroke();

  return canvas;
}

/* ===== الرسم مع تكبير وتسميك الشعارات النصية ===== */
function renderGlassify(logoCanvas) {
  if (!BASE_GLASS) BASE_GLASS = buildBaseGlass();
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(BASE_GLASS, 0, 0);

  if (logoCanvas) {
    const aspect = logoCanvas.width / logoCanvas.height;
    let maxW, maxH;

    if (aspect >= 2.2)      { maxW = S * 0.70; maxH = S * 0.46; } // wordmark طويل جداً
    else if (aspect >= 1.45){ maxW = S * 0.64; maxH = S * 0.50; } // wordmark متوسط
    else if (aspect <= 0.72){ maxW = S * 0.46; maxH = S * 0.60; } // شعار عمودي
    else                    { maxW = S * 0.54; maxH = S * 0.54; } // مربع/دائري

    let scale = Math.min(maxW / logoCanvas.width, maxH / logoCanvas.height);
    const maxDim = Math.max(logoCanvas.width, logoCanvas.height) * scale;
    if (maxDim < S * 0.42) scale *= (S * 0.44) / maxDim;

    const gw = Math.round(logoCanvas.width * scale);
    const gh = Math.round(logoCanvas.height * scale);
    const gx = Math.round((S - gw) / 2);
    const gy = Math.round((S - gh) / 2);

    // ظل ناعم
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.34)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    ctx.drawImage(logoCanvas, gx, gy, gw, gh);
    ctx.restore();

    // تسميك الشعارات النصية الرفيعة عبر رسمها بإزاحات صغيرة
    const isWordmark = aspect > 1.55;
    if (isWordmark) {
      const d = Math.max(1, Math.round(S * 0.0018));
      const offsets = [[-d,0],[d,0],[0,-d],[0,d],[-d,-d],[d,d],[-d,d],[d,-d]];
      for (const [ox, oy] of offsets) {
        ctx.drawImage(logoCanvas, gx + ox, gy + oy, gw, gh);
      }
    }

    // الشعار نفسه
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

/* ===== جلب التطبيقات ===== */
function pickIconUrl(a) {
  const base = a.artworkUrl512 || a.artworkUrl100;
  if (!base) return null;
  return base.replace(/512x512bb/, '1024x1024bb').replace(/100x100bb/, '1024x1024bb');
}

async function fetchApps(target) {
  const seen = new Set(), seenBundle = new Set(), apps = [];
  for (const country of COUNTRIES) {
    if (apps.length >= target) break;
    for (const term of TERMS) {
      if (apps.length >= target) break;
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=200`;
        const res = await fetch(url);
        if (res.status === 429) { console.log('⏸ rate limit 60s'); await sleep(60000); continue; }
        if (!res.ok) continue;
        const data = await res.json();
        for (const a of (data.results || [])) {
          const key = a.bundleId || String(a.trackId);
          if (seen.has(a.trackId) || seenBundle.has(key)) continue;
          const iconUrl = pickIconUrl(a);
          if (!iconUrl) continue;
          seen.add(a.trackId); seenBundle.add(key);
          apps.push({
            id: String(a.trackId),
            bundleId: a.bundleId || '',
            name: a.trackName || '',
            genre: a.primaryGenreName || 'Utilities',
            iconUrl
          });
          if (apps.length % 1000 === 0) console.log(`  ↳ fetched ${apps.length}/${target}`);
          if (apps.length >= target) break;
        }
      } catch (e) { console.log('fetch err:', e.message); }
      await sleep(3200);
    }
  }
  return apps;
}

/* ===== المعالجة ===== */
const seenNames = new Set();
const seenHashes = new Set();

async function processApp(app) {
  const nameKey = normalize(app.name.split(/[:|\-–—(\[]/)[0]);
  if (nameKey && seenNames.has(nameKey)) return { ok: false, reason: 'dup-name' };

  const logo = await getSilverLogo(app);
  if (!logo) return { ok: false, reason: 'no-logo' };

  const hash = aHash(logo.canvas);
  if (seenHashes.has(hash)) return { ok: false, reason: 'dup-logo' };

  seenNames.add(nameKey);
  seenHashes.add(hash);

  const safe = String(app.id).replace(/[^\w.-]/g, '_');
  const ext = FORMAT === 'png' ? 'png' : 'webp';
  const outPath = path.join(OUT_DIR, `${safe}.${ext}`);

  const canvas = renderGlassify(logo.canvas);
  const buf = FORMAT === 'png'
    ? canvas.toBuffer('image/png')
    : canvas.toBuffer('image/webp', QUALITY);
  await fs.writeFile(outPath, buf);
  return { ok: true, source: logo.source };
}

async function runPool(items, worker, concurrency = 8) {
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try { await worker(items[i], i); } catch {}
    }
  }));
}

async function makePreview() {
  const all = (await fs.readdir(OUT_DIR)).filter(f => /\.(png|webp)$/i.test(f));
  if (!all.length) return;
  const files = all.length > 64
    ? Array.from({length: 64}, (_, i) => all[Math.floor(i * all.length / 64)])
    : all.slice(0, 64);
  const cols = 8, cell = 140;
  const rows = Math.ceil(files.length / cols);
  const canvas = createCanvas(cols*cell, rows*cell);
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0, '#1a0b3d');
  bg.addColorStop(0.5, '#132b6b');
  bg.addColorStop(1, '#071133');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const glow = ctx.createRadialGradient(canvas.width*0.3, canvas.height*0.7, 10, canvas.width*0.3, canvas.height*0.7, canvas.width*0.7);
  glow.addColorStop(0, 'rgba(56,139,253,0.55)');
  glow.addColorStop(1, 'rgba(56,139,253,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < files.length; i++) {
    try {
      const img = await loadImage(path.join(OUT_DIR, files[i]));
      ctx.drawImage(img, (i%cols)*cell+10, Math.floor(i/cols)*cell+10, cell-20, cell-20);
    } catch {}
  }
  await fs.writeFile('preview.jpg', canvas.toBuffer('image/jpeg', 88));
  console.log('✅ preview.jpg created');
}

async function makeZip() {
  await new Promise((resolve, reject) => {
    const output = createWriteStream('glassora_icons.zip');
    const archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(OUT_DIR, false);
    archive.file('apps.json', { name: 'apps.json' });
    archive.file('preview.jpg', { name: 'preview.jpg' });
    archive.finalize();
  });
  const st = await fs.stat('glassora_icons.zip');
  console.log(`✅ ZIP ready: ${(st.size/1024/1024).toFixed(1)} MB`);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const fetchN = Math.min(60000, Math.ceil(TARGET * FETCH_MULT));
  console.log(`🎯 Target: ${TARGET} | Fetch: ${fetchN} | Out: ${OUT_SIZE}px ${FORMAT.toUpperCase()} | v6 SoftMatte`);

  await initSimpleIcons();
  await initLocalLogos();

  console.log('📥 Fetching apps from iTunes...');
  const apps = await fetchApps(fetchN);
  await fs.writeFile('apps.json', JSON.stringify(apps, null, 2));
  console.log(`✅ Fetched ${apps.length} apps`);

  let done = 0, dupName = 0, dupLogo = 0, noLogo = 0;
  const t0 = Date.now();
  await runPool(apps, async (app, i) => {
    const r = await processApp(app);
    if (r.ok) done++;
    else if (r.reason === 'dup-name') dupName++;
    else if (r.reason === 'dup-logo') dupLogo++;
    else noLogo++;
    if ((i+1) % 500 === 0) {
      const el = ((Date.now()-t0)/1000).toFixed(0);
      console.log(`Progress: ${i+1}/${apps.length} | ok=${done} | dupName=${dupName} dupLogo=${dupLogo} noLogo=${noLogo} | ${el}s`);
    }
  }, 8);

  console.log(`✅ FINAL: ${done} unique icons (dup-name:${dupName}, dup-logo:${dupLogo}, no-logo:${noLogo})`);
  if (done < TARGET) console.log(`⚠️ أقل من الهدف (${done}/${TARGET}). زد FETCH_MULT أو استمر بدفعة ثانية.`);

  await makePreview();
  await makeZip();
}

main().catch(e => { console.error(e); process.exit(1); });
