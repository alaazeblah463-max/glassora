import { createCanvas, loadImage } from '@napi-rs/canvas';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

const TARGET   = parseInt(process.env.TARGET   || '100', 10);
const OUT_SIZE = parseInt(process.env.OUT_SIZE || '1024', 10);
const FORMAT   = (process.env.FORMAT || 'png').toLowerCase();
const QUALITY  = parseInt(process.env.QUALITY  || '90', 10);
const OUT_DIR  = 'output';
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

function clipRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderGlass(iconImg) {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const cx = S / 2, cy = S / 2;
  const a = 460, b = 460, n = 5;

  // 1) ظل خارجي خفيف
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.fillStyle = 'rgba(120, 114, 128, 0.06)';
  ctx.fill();
  ctx.restore();

  // 2) قص الحاوية
  ctx.save();
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.clip();

  // غشاء زجاجي فاتح شفاف (نسخة معتمدة)
  const body = ctx.createLinearGradient(cx, cy - b, cx, cy + b);
  body.addColorStop(0.00, 'rgba(235, 233, 244, 0.22)');
  body.addColorStop(0.25, 'rgba(205, 202, 216, 0.14)');
  body.addColorStop(0.55, 'rgba(175, 172, 188, 0.09)');
  body.addColorStop(0.82, 'rgba(155, 152, 168, 0.11)');
  body.addColorStop(1.00, 'rgba(225, 223, 236, 0.18)');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, S, S);

  const topMist = ctx.createLinearGradient(cx, cy - b, cx, cy + b * 0.16);
  topMist.addColorStop(0.00, 'rgba(255, 255, 255, 0.16)');
  topMist.addColorStop(0.36, 'rgba(255, 255, 255, 0.04)');
  topMist.addColorStop(1.00, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topMist;
  ctx.fillRect(0, 0, S, S);

  const botShade = ctx.createLinearGradient(cx, cy + b * 0.50, cx, cy + b);
  botShade.addColorStop(0.00, 'rgba(20, 16, 28, 0)');
  botShade.addColorStop(0.85, 'rgba(20, 16, 28, 0.03)');
  botShade.addColorStop(1.00, 'rgba(255, 255, 255, 0.14)');
  ctx.fillStyle = botShade;
  ctx.fillRect(0, cy + b * 0.50, S, b * 0.50);

  // حبيبات
  ctx.save();
  ctx.globalAlpha = 0.45;
  for (let x = 0; x < S; x += 256)
    for (let y = 0; y < S; y += 256)
      ctx.drawImage(noiseCanvas, x, y);
  ctx.restore();

  // سمك الحواف الداخلي
  ctx.save();
  superellipsePath(ctx, cx, cy, a - 14, b - 14, n);
  const groove = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  groove.addColorStop(0.00, 'rgba(0, 0, 0, 0.03)');
  groove.addColorStop(0.45, 'rgba(0, 0, 0, 0.10)');
  groove.addColorStop(1.00, 'rgba(0, 0, 0, 0.18)');
  ctx.strokeStyle = groove; ctx.lineWidth = 8; ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a - 20, b - 20, n);
  const innerLight = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  innerLight.addColorStop(0.00, 'rgba(255, 255, 255, 0.64)');
  innerLight.addColorStop(0.32, 'rgba(255, 255, 255, 0.16)');
  innerLight.addColorStop(0.65, 'rgba(255, 255, 255, 0.04)');
  innerLight.addColorStop(1.00, 'rgba(255, 255, 255, 0.18)');
  ctx.strokeStyle = innerLight; ctx.lineWidth = 4; ctx.stroke();
  ctx.restore();

  ctx.restore();

  // الحافة الخارجية
  superellipsePath(ctx, cx, cy, a - 2, b - 2, n);
  const outerRim = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  outerRim.addColorStop(0.00, 'rgba(255, 255, 255, 0.86)');
  outerRim.addColorStop(0.30, 'rgba(248, 246, 255, 0.42)');
  outerRim.addColorStop(0.65, 'rgba(225, 223, 235, 0.22)');
  outerRim.addColorStop(1.00, 'rgba(255, 255, 255, 0.50)');
  ctx.strokeStyle = outerRim; ctx.lineWidth = 3.5; ctx.stroke();

  // الأيقونة الأصلية في الوسط
  if (iconImg) {
    const iconSize = Math.round(S * 0.58);
    const gx = Math.round((S - iconSize) / 2);
    const gy = Math.round((S - iconSize) / 2);
    const r = iconSize * 0.225;

    // ظل
    ctx.save();
    clipRoundedRect(ctx, gx, gy, iconSize, iconSize, r);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fillRect(gx, gy, iconSize, iconSize);
    ctx.restore();

    // الأيقونة الأصلية
    ctx.save();
    clipRoundedRect(ctx, gx, gy, iconSize, iconSize, r);
    ctx.drawImage(iconImg, gx, gy, iconSize, iconSize);
    ctx.restore();
  }

  // تصغير نهائي
  const out = createCanvas(OUT_SIZE, OUT_SIZE);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  return out;
}

function pickIconUrl(a) {
  const base = a.artworkUrl512 || a.artworkUrl100;
  if (!base) return null;
  return base.replace(/512x512bb/, '1024x1024bb').replace(/100x100bb/, '1024x1024bb');
}

async function fetchApps(target) {
  const seen = new Set();
  const apps = [];
  for (const country of COUNTRIES) {
    if (apps.length >= target) break;
    for (const term of TERMS) {
      if (apps.length >= target) break;
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=200`;
        const res = await fetch(url);
        if (res.status === 429) { console.log('⏸ rate limit, waiting 60s'); await sleep(60000); continue; }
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

async function downloadIcon(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) return null;
    return await loadImage(buf);
  } catch { return null; }
}

async function processApp(app) {
  let img = await downloadIcon(app.iconUrl);
  if (!img && app.iconUrl.includes('1024x1024bb')) {
    img = await downloadIcon(app.iconUrl.replace(/1024x1024bb/, '512x512bb'));
  }
  if (!img) return { ok: false };

  const canvas = renderGlass(img);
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
  const files = (await fs.readdir(OUT_DIR)).filter(f => /\.(png|webp)$/i.test(f)).slice(0, 60);
  if (!files.length) return;
  const cols = 8, cell = 140;
  const rows = Math.ceil(files.length / cols);
  const canvas = createCanvas(cols * cell, rows * cell);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#120e16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < files.length; i++) {
    try {
      const img = await loadImage(path.join(OUT_DIR, files[i]));
      ctx.drawImage(img, (i % cols) * cell + 10, Math.floor(i / cols) * cell + 10, cell - 20, cell - 20);
    } catch {}
  }
  await fs.writeFile('preview.jpg', canvas.toBuffer('image/jpeg', 85));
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
  console.log(`✅ ZIP ready: ${(st.size / 1024 / 1024).toFixed(1)} MB`);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  console.log(`🎯 Target: ${TARGET} | Out: ${OUT_SIZE}px ${FORMAT.toUpperCase()}`);

  console.log('📥 Fetching apps from iTunes...');
  const apps = await fetchApps(TARGET);
  await fs.writeFile('apps.json', JSON.stringify(apps, null, 2));
  console.log(`✅ Fetched ${apps.length} apps`);

  let done = 0, fail = 0;
  const t0 = Date.now();
  await runPool(apps, async (app, i) => {
    const r = await processApp(app);
    if (r.ok) done++; else fail++;
    if ((i + 1) % 10 === 0) {
      const el = ((Date.now() - t0) / 1000).toFixed(0);
      console.log(`Progress: ${i + 1}/${apps.length} | ok=${done} fail=${fail} | ${el}s`);
    }
  }, 6);
  console.log(`✅ Rendered: ${done} ok, ${fail} fail`);

  await makePreview();
  await makeZip();
}

main().catch(e => { console.error(e); process.exit(1); });
