import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

const TARGET   = parseInt(process.env.TARGET   || '100', 10);
const OUT_SIZE = parseInt(process.env.OUT_SIZE || '1024', 10);
const FORMAT   = (process.env.FORMAT || 'png').toLowerCase();
const QUALITY  = parseInt(process.env.QUALITY  || '90', 10);
const OUT_DIR  = 'output';
const LOGOS_DIR = 'logos-apps/logos';
const S        = 1024;

const TERMS = ['app','game','music','photo','video','chat','social','bank','shop',
  'news','weather','map','travel','fitness','health','food','sport','education',
  'book','movie','tv','radio','tool','utility','productivity','business','finance',
  'crypto','dating','messenger','camera','editor','pdf','note','calendar','task',
  'browser','vpn','security','cleaner','launcher','keyboard','widget','theme',
  'wallpaper','sound','stream','podcast','ebook','translator','dictionary',
  'learning','language','math','kids','puzzle','action','racing','card','board',
  'strategy','rpg','casual','arcade','shooter','adventure','simulation','trivia',
  'chess','car','football','basketball','piano','guitar','cooking','recipe','diet',
  'sleep','meditation','yoga','run'];

const COUNTRIES = ['us','gb','ca','au','de','fr','it','es','nl','be','ch','at',
  'se','no','dk','fi','pl','ru','tr','ua','in','id','th','vn','my','ph','sg',
  'jp','kr','hk','tw','br','mx','ar','cl','co','pe','eg','sa','ae','il','za'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ============ Squircle ============ */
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

/* ============ فهرس شعارات SVG المحلية ============ */
let logoIndex = new Map();

async function buildLogoIndex() {
  try {
    const files = await fs.readdir(LOGOS_DIR);
    for (const f of files) {
      if (!f.endsWith('.svg')) continue;
      const slug = f.replace('.svg', '').toLowerCase();
      logoIndex.set(slug, path.join(LOGOS_DIR, f));
    }
    console.log(`📚 Logo library index: ${logoIndex.size} SVGs loaded`);
  } catch (e) {
    console.log('⚠️ logos-apps not found, will use CDN fallback');
  }
}

function normalizeSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .replace(/^the/, '');
}

function findLocalLogo(appName) {
  const slug = normalizeSlug(appName);
  if (logoIndex.has(slug)) return logoIndex.get(slug);
  // محاولة مطابقة جزئية
  for (const [key, val] of logoIndex) {
    if (key.includes(slug) || slug.includes(key)) return val;
  }
  return null;
}

async function loadSvgAsImage(svgBuffer) {
  const png = await sharp(svgBuffer, { density: 300 })
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  return await loadImage(png);
}

async function getLogoImage(app) {
  // 1) محاولة من مكتبة logos-apps المحلية
  const local = findLocalLogo(app.name);
  if (local) {
    try {
      const buf = await fs.readFile(local);
      return await loadSvgAsImage(buf);
    } catch {}
  }
  // 2) محاولة من Simple Icons CDN
  const slug = normalizeSlug(app.name);
  try {
    const res = await fetch(`https://cdn.simpleicons.org/${slug}/white`, {
      signal: AbortSignal.timeout(10000)
    });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 200) return await loadSvgAsImage(buf);
    }
  } catch {}
  // 3) Fallback: الأيقونة الأصلية مع إزالة الخلفية (قص بسيط)
  return await getFallbackImage(app);
}

async function getFallbackImage(app) {
  const res = await fetch(app.iconUrl, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const img = await loadImage(buf);
  // استخدم الأيقونة كما هي مع تحويل فضي
  const M = 512;
  const c = createCanvas(M, M);
  const ctx = c.getContext('2d');
  const side = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, M, M);
  const id = ctx.getImageData(0, 0, M, M);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];
    const s = Math.max(60, Math.min(255, (L - 128) * 1.1 + 180));
    d[i] = Math.min(255, s+4); d[i+1] = Math.min(255, s+2); d[i+2] = s;
  }
  ctx.putImageData(id, 0, 0);
  return await loadImage(c.toBuffer('image/png'));
}

/* ============ محرك الزجاج (نفس المعتمد) ============ */
function renderSubtleGlass(glyphCanvas) {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const cx = S/2, cy = S/2, a = 460, b = 460, n = 5;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.fillStyle = 'rgba(120,114,128,0.06)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.clip();

  const body = ctx.createLinearGradient(cx, cy-b, cx, cy+b);
  body.addColorStop(0.00, 'rgba(235,233,244,0.22)');
  body.addColorStop(0.25, 'rgba(205,202,216,0.14)');
  body.addColorStop(0.55, 'rgba(175,172,188,0.09)');
  body.addColorStop(0.82, 'rgba(155,152,168,0.11)');
  body.addColorStop(1.00, 'rgba(225,223,236,0.18)');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, S, S);

  const topMist = ctx.createLinearGradient(cx, cy-b, cx, cy+b*0.16);
  topMist.addColorStop(0.00, 'rgba(255,255,255,0.16)');
  topMist.addColorStop(0.36, 'rgba(255,255,255,0.04)');
  topMist.addColorStop(1.00, 'rgba(255,255,255,0)');
  ctx.fillStyle = topMist;
  ctx.fillRect(0, 0, S, S);

  const botShade = ctx.createLinearGradient(cx, cy+b*0.50, cx, cy+b);
  botShade.addColorStop(0.00, 'rgba(20,16,28,0)');
  botShade.addColorStop(0.85, 'rgba(20,16,28,0.03)');
  botShade.addColorStop(1.00, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = botShade;
  ctx.fillRect(0, cy+b*0.50, S, b*0.50);

  ctx.save();
  ctx.globalAlpha = 0.45;
  for (let x=0; x<S; x+=256)
    for (let y=0; y<S; y+=256)
      ctx.drawImage(noiseCanvas, x, y);
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a-14, b-14, n);
  const groove = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  groove.addColorStop(0.00, 'rgba(0,0,0,0.03)');
  groove.addColorStop(0.45, 'rgba(0,0,0,0.10)');
  groove.addColorStop(1.00, 'rgba(0,0,0,0.18)');
  ctx.strokeStyle = groove; ctx.lineWidth = 8; ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a-20, b-20, n);
  const innerLight = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  innerLight.addColorStop(0.00, 'rgba(255,255,255,0.64)');
  innerLight.addColorStop(0.32, 'rgba(255,255,255,0.16)');
  innerLight.addColorStop(0.65, 'rgba(255,255,255,0.04)');
  innerLight.addColorStop(1.00, 'rgba(255,255,255,0.18)');
  ctx.strokeStyle = innerLight; ctx.lineWidth = 4; ctx.stroke();
  ctx.restore();
  ctx.restore();

  superellipsePath(ctx, cx, cy, a-2, b-2, n);
  const outerRim = ctx.createLinearGradient(cx-a, cy-b, cx+a, cy+b);
  outerRim.addColorStop(0.00, 'rgba(255,255,255,0.86)');
  outerRim.addColorStop(0.30, 'rgba(248,246,255,0.42)');
  outerRim.addColorStop(0.65, 'rgba(225,223,235,0.22)');
  outerRim.addColorStop(1.00, 'rgba(255,255,255,0.50)');
  ctx.strokeStyle = outerRim; ctx.lineWidth = 3.5; ctx.stroke();

  if (glyphCanvas) {
    const maxSize = Math.round(S * 0.54);
    const ratio = glyphCanvas.width / glyphCanvas.height;
    let gw, gh;
    if (ratio >= 1) { gw = maxSize; gh = Math.round(maxSize/ratio); }
    else { gh = maxSize; gw = Math.round(maxSize*ratio); }
    const gx = Math.round((S-gw)/2), gy = Math.round((S-gh)/2);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.36)';
    ctx.shadowBlur = 16; ctx.shadowOffsetY = 7;
    ctx.drawImage(glyphCanvas, gx, gy, gw, gh);
    ctx.restore();
    ctx.drawImage(glyphCanvas, gx, gy, gw, gh);
  }

  const out = createCanvas(OUT_SIZE, OUT_SIZE);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  return out;
}

/* ============ جلب التطبيقات ============ */
function pickIconUrl(a) {
  const base = a.artworkUrl512 || a.artworkUrl100;
  if (!base) return null;
  return base.replace(/512x512bb/, '1024x1024bb').replace(/100x100bb/, '1024x1024bb');
}

async function fetchApps(target) {
  const seen = new Set(), apps = [];
  for (const country of COUNTRIES) {
    if (apps.length >= target) break;
    for (const term of TERMS) {
      if (apps.length >= target) break;
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=200`;
        const res = await fetch(url);
        if (res.status === 429) { await sleep(60000); continue; }
        if (!res.ok) continue;
        const data = await res.json();
        for (const a of (data.results || [])) {
          if (seen.has(a.trackId)) continue;
          const iconUrl = pickIconUrl(a);
          if (!iconUrl) continue;
          seen.add(a.trackId);
          apps.push({ id: String(a.trackId), name: a.trackName || '', iconUrl });
          console.log(`  ↳ ${apps.length}/${target}: ${a.trackName}`);
          if (apps.length >= target) break;
        }
      } catch (e) { console.log('fetch err:', e.message); }
      await sleep(3200);
    }
  }
  return apps;
}

async function processApp(app) {
  const logoImg = await getLogoImage(app);
  if (!logoImg) return { ok: false };
  const canvas = renderSubtleGlass(logoImg);
  const safe = String(app.id).replace(/[^\w.-]/g, '_');
  const ext = FORMAT === 'png' ? 'png' : 'webp';
  const buf = FORMAT === 'png'
    ? canvas.toBuffer('image/png')
    : canvas.toBuffer('image/webp', QUALITY);
  await fs.writeFile(path.join(OUT_DIR, `${safe}.${ext}`), buf);
  return { ok: true };
}

async function runPool(items, worker, concurrency = 6) {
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
  const files = (await fs.readdir(OUT_DIR)).filter(f => /\.(png|webp)$/i.test(f)).slice(0, 64);
  if (!files.length) return;
  const cols = 8, cell = 140;
  const rows = Math.ceil(files.length / cols);
  const canvas = createCanvas(cols*cell, rows*cell);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c080c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const g1 = ctx.createRadialGradient(canvas.width*0.7, canvas.height*0.1, 10, canvas.width*0.7, canvas.height*0.1, canvas.width*0.7);
  g1.addColorStop(0, 'rgba(88,56,69,0.95)');
  g1.addColorStop(1, 'rgba(88,56,69,0)');
  ctx.fillStyle = g1; ctx.fillRect(0, 0, canvas.width, canvas.height);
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
  console.log(`🎯 Target: ${TARGET} | Out: ${OUT_SIZE}px ${FORMAT.toUpperCase()}`);
  await buildLogoIndex();
  console.log('📥 Fetching apps from iTunes...');
  const apps = await fetchApps(TARGET);
  await fs.writeFile('apps.json', JSON.stringify(apps, null, 2));
  console.log(`✅ Fetched ${apps.length} apps`);

  let done = 0, fail = 0;
  const t0 = Date.now();
  await runPool(apps, async (app, i) => {
    const r = await processApp(app);
    if (r.ok) done++; else fail++;
    if ((i+1) % 10 === 0) {
      const el = ((Date.now()-t0)/1000).toFixed(0);
      console.log(`Progress: ${i+1}/${apps.length} | ok=${done} fail=${fail} | ${el}s`);
    }
  }, 6);
  console.log(`✅ Rendered: ${done} ok, ${fail} fail`);
  await makePreview();
  await makeZip();
}

main().catch(e => { console.error(e); process.exit(1); });
