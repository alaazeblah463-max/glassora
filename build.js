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

/* ====== Squircle ====== */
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

/* ====== حبيبات الزجاج المصنفر ====== */
function createFrostNoise() {
  const nc = createCanvas(256, 256);
  const nctx = nc.getContext('2d');
  const img = nctx.createImageData(256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random() > 0.5 ? 255 : 0;
    d[i] = d[i+1] = d[i+2] = v;
    d[i+3] = Math.floor(Math.random() * 8);
  }
  nctx.putImageData(img, 0, 0);
  return nc;
}
const noiseCanvas = createFrostNoise();

/* ====== استخراج الشعار الرسمي من الأيقونة الأصلية ====== */
function extractGlyph(iconImg) {
  const W = 512;
  const c = createCanvas(W, W);
  const ctx = c.getContext('2d');
  // قص مربع من المنتصف
  const side = Math.min(iconImg.width, iconImg.height);
  ctx.drawImage(iconImg,
    (iconImg.width - side) / 2, (iconImg.height - side) / 2, side, side,
    0, 0, W, W);

  const imgData = ctx.getImageData(0, 0, W, W);
  const d = imgData.data;
  const mask = new Uint8Array(W * W);

  // 1) هل الأيقونة شفافة أصلاً؟
  let transparentCount = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 60) transparentCount++;
  const isTransparent = transparentCount > W * W * 0.03;

  if (isTransparent) {
    for (let i = 0; i < W * W; i++) mask[i] = d[i * 4 + 3] > 50 ? 1 : 0;
  } else {
    // 2) لون الخلفية من إطار الحواف (10 بكسل)
    const border = [];
    const m = 12;
    for (let x = m; x < W - m; x += 4) {
      for (let t = 0; t < m; t += 4) {
        border.push([x, t], [x, W - 1 - t]);
      }
    }
    for (let y = m; y < W - m; y += 4) {
      for (let t = 0; t < m; t += 4) {
        border.push([t, y], [W - 1 - t, y]);
      }
    }
    const rs = [], gs = [], bs = [];
    for (const [x, y] of border) {
      const i = (y * W + x) * 4;
      rs.push(d[i]); gs.push(d[i + 1]); bs.push(d[i + 2]);
    }
    const median = arr => { arr.sort((a, b) => a - b); return arr[Math.floor(arr.length / 2)]; };
    const bgR = median(rs), bgG = median(gs), bgB = median(bs);

    // تشتت الخلفية (هل هي متدرجة/صورة أم لون موحّد؟)
    let varSum = 0;
    for (let i = 0; i < rs.length; i++) {
      varSum += Math.abs(rs[i] - bgR) + Math.abs(gs[i] - bgG) + Math.abs(bs[i] - bgB);
    }
    const avgVar = varSum / rs.length;

    if (avgVar < 42) {
      // خلفية موحّدة: استخرج الشعار بالفرق عن لون الخلفية
      for (let i = 0; i < W * W; i++) {
        const r = d[i*4], g = d[i*4+1], b = d[i*4+2];
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        mask[i] = dist > 55 ? 1 : 0;
      }
    } else {
      // خلفية متدرجة/صورة: استخرج الشعار الأبيض/الفاتح منخفض التشبع
      for (let i = 0; i < W * W; i++) {
        const r = d[i*4], g = d[i*4+1], b = d[i*4+2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const isWhiteish = mn > 165 && (mx - mn) < 75;
        mask[i] = isWhiteish ? 1 : 0;
      }
    }
  }

  // تنظيف الضجيج (3x3 majority)
  const clean = new Uint8Array(W * W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < W && ny >= 0 && ny < W) {
            sum += mask[ny * W + nx]; cnt++;
          }
        }
      }
      clean[y * W + x] = (sum / cnt) >= 0.5 ? 1 : 0;
    }
  }

  let onCount = 0;
  for (let i = 0; i < W * W; i++) onCount += clean[i];
  const ratio = onCount / (W * W);

  // إذا فشل الاستخراج (فارغ أو ممتلئ): استخدم الأيقونة كاملة كدرجات فضي
  let useMask = clean;
  if (ratio < 0.025 || ratio > 0.70) {
    useMask = new Uint8Array(W * W);
    for (let i = 0; i < W * W; i++) {
      const lum = 0.299*d[i*4] + 0.587*d[i*4+1] + 0.114*d[i*4+2];
      useMask[i] = lum > 110 ? 1 : 0;
    }
  }

  // بناء قناع أبيض شفاف
  const maskCanvas = createCanvas(W, W);
  const mctx = maskCanvas.getContext('2d');
  const outImg = mctx.createImageData(W, W);
  for (let i = 0; i < W * W; i++) {
    outImg.data[i*4] = 255;
    outImg.data[i*4+1] = 255;
    outImg.data[i*4+2] = 255;
    outImg.data[i*4+3] = useMask[i] ? 255 : 0;
  }
  mctx.putImageData(outImg, 0, 0);

  // تلوين القناع بتدرج الفضي (نفس ألوان الصورة الثانية)
  const silverCanvas = createCanvas(W, W);
  const sctx = silverCanvas.getContext('2d');
  sctx.drawImage(maskCanvas, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  const grad = sctx.createLinearGradient(0, 0, 0, W);
  grad.addColorStop(0.00, '#ffffff');
  grad.addColorStop(0.32, '#f9f9fd');
  grad.addColorStop(0.68, '#e6e5ee');
  grad.addColorStop(1.00, '#cac9d4');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, W, W);

  // إضافة بروز داخلي (Puff/Emboss) خفيف
  sctx.globalCompositeOperation = 'source-atop';
  const puff = sctx.createLinearGradient(0, 0, 0, W);
  puff.addColorStop(0.00, 'rgba(255,255,255,0.65)');
  puff.addColorStop(0.28, 'rgba(255,255,255,0.12)');
  puff.addColorStop(0.68, 'rgba(0,0,0,0)');
  puff.addColorStop(1.00, 'rgba(20,16,28,0.14)');
  sctx.fillStyle = puff;
  sctx.fillRect(0, 0, W, W);

  return silverCanvas;
}

/* ====== رسم حاوية الزجاج الدخاني الفاتح + الشعار ====== */
function renderGlass(silverGlyph) {
  const canvas = createCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const cx = S / 2, cy = S / 2;
  const a = 460, b = 460, n = 5;

  // 1) ظل خارجي خفيف فقط خارج الحاوية (رسم في طبقة خلفية مع استبعاد الداخل)
  const shadowLayer = createCanvas(S, S);
  const shCtx = shadowLayer.getContext('2d');
  shCtx.save();
  shCtx.shadowColor = 'rgba(0,0,0,0.32)';
  shCtx.shadowBlur = 24;
  shCtx.shadowOffsetY = 10;
  superellipsePath(shCtx, cx, cy, a, b, n);
  shCtx.fillStyle = 'rgba(0,0,0,0.35)';
  shCtx.fill();
  shCtx.restore();
  // اقتطع داخل الحاوية من طبقة الظل حتى لا يسود الزجاج الشفاف
  shCtx.globalCompositeOperation = 'destination-out';
  superellipsePath(shCtx, cx, cy, a - 2, b - 2, n);
  shCtx.fillStyle = '#000';
  shCtx.fill();
  ctx.drawImage(shadowLayer, 0, 0);

  // 2) قص الحاوية
  ctx.save();
  superellipsePath(ctx, cx, cy, a, b, n);
  ctx.clip();

  // أ) جسم زجاج دخاني فضي فاتح وشفاف (مطابق للصورة الثانية)
  const body = ctx.createLinearGradient(cx, cy - b, cx, cy + b);
  body.addColorStop(0.00, 'rgba(210, 206, 218, 0.56)');
  body.addColorStop(0.22, 'rgba(175, 171, 185, 0.44)');
  body.addColorStop(0.52, 'rgba(132, 128, 142, 0.36)');
  body.addColorStop(0.80, 'rgba(108, 104, 118, 0.42)');
  body.addColorStop(1.00, 'rgba(182, 178, 192, 0.50)');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, S, S);

  // ب) إضاءة علوية خطية
  const topMist = ctx.createLinearGradient(cx, cy - b, cx, cy + b * 0.18);
  topMist.addColorStop(0.00, 'rgba(255, 255, 255, 0.28)');
  topMist.addColorStop(0.38, 'rgba(255, 255, 255, 0.08)');
  topMist.addColorStop(1.00, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topMist;
  ctx.fillRect(0, 0, S, S);

  // ج) عمق سفلي + ارتداد ضوء سفلي
  const botShade = ctx.createLinearGradient(cx, cy + b * 0.45, cx, cy + b);
  botShade.addColorStop(0.00, 'rgba(18, 14, 24, 0)');
  botShade.addColorStop(0.82, 'rgba(18, 14, 24, 0.10)');
  botShade.addColorStop(1.00, 'rgba(255, 255, 255, 0.20)');
  ctx.fillStyle = botShade;
  ctx.fillRect(0, cy + b * 0.45, S, b * 0.55);

  // د) حبيبات مصنفر
  ctx.save();
  ctx.globalAlpha = 0.45;
  for (let x = 0; x < S; x += 256)
    for (let y = 0; y < S; y += 256)
      ctx.drawImage(noiseCanvas, x, y);
  ctx.restore();

  // هـ) سمك الحواف الداخلي
  ctx.save();
  superellipsePath(ctx, cx, cy, a - 14, b - 14, n);
  const groove = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  groove.addColorStop(0.00, 'rgba(0, 0, 0, 0.04)');
  groove.addColorStop(0.45, 'rgba(0, 0, 0, 0.12)');
  groove.addColorStop(1.00, 'rgba(0, 0, 0, 0.20)');
  ctx.strokeStyle = groove; ctx.lineWidth = 8; ctx.stroke();
  ctx.restore();

  ctx.save();
  superellipsePath(ctx, cx, cy, a - 20, b - 20, n);
  const innerLight = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  innerLight.addColorStop(0.00, 'rgba(255, 255, 255, 0.68)');
  innerLight.addColorStop(0.32, 'rgba(255, 255, 255, 0.18)');
  innerLight.addColorStop(0.65, 'rgba(255, 255, 255, 0.04)');
  innerLight.addColorStop(1.00, 'rgba(255, 255, 255, 0.20)');
  ctx.strokeStyle = innerLight; ctx.lineWidth = 4; ctx.stroke();
  ctx.restore();

  ctx.restore(); // نهاية القص

  // 3) الحافة الخارجية الشعرية
  superellipsePath(ctx, cx, cy, a - 2, b - 2, n);
  const outerRim = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  outerRim.addColorStop(0.00, 'rgba(255, 255, 255, 0.90)');
  outerRim.addColorStop(0.30, 'rgba(248, 246, 255, 0.46)');
  outerRim.addColorStop(0.65, 'rgba(225, 223, 235, 0.24)');
  outerRim.addColorStop(1.00, 'rgba(255, 255, 255, 0.54)');
  ctx.strokeStyle = outerRim; ctx.lineWidth = 3.5; ctx.stroke();

  // 4) الشعار الفضي البارز في المنتصف (بدون أي مربع أسود!)
  if (silverGlyph) {
    const glyphSize = Math.round(S * 0.54);
    const gx = Math.round((S - glyphSize) / 2);
    const gy = Math.round((S - glyphSize) / 2);

    // ظل ناعم يتبع شكل الشعار فقط
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.40)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(silverGlyph, gx, gy, glyphSize, glyphSize);
    ctx.restore();

    // الشعار نفسه
    ctx.drawImage(silverGlyph, gx, gy, glyphSize, glyphSize);
  }

  // تصغير نهائي ناعم
  const out = createCanvas(OUT_SIZE, OUT_SIZE);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  return out;
}

/* ====== جلب التطبيقات من iTunes ====== */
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

  const glyph = extractGlyph(img);
  const canvas = renderGlass(glyph);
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

/* ====== المعاينة بخلفية مطابقة للصورة الثانية ====== */
async function makePreview() {
  const files = (await fs.readdir(OUT_DIR)).filter(f => /\.(png|webp)$/i.test(f)).slice(0, 60);
  if (!files.length) return;
  const cols = 8, cell = 140;
  const rows = Math.ceil(files.length / cols);
  const canvas = createCanvas(cols * cell, rows * cell);
  const ctx = canvas.getContext('2d');

  // خلفية مطابقة لـ phone-box في HTML
  ctx.fillStyle = '#1a1218';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const g1 = ctx.createRadialGradient(canvas.width * 0.7, canvas.height * 0.08, 10, canvas.width * 0.7, canvas.height * 0.08, canvas.width * 0.7);
  g1.addColorStop(0, 'rgba(88, 56, 69, 0.95)');
  g1.addColorStop(1, 'rgba(88, 56, 69, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < files.length; i++) {
    try {
      const img = await loadImage(path.join(OUT_DIR, files[i]));
      ctx.drawImage(img, (i % cols) * cell + 10, Math.floor(i / cols) * cell + 10, cell - 20, cell - 20);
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
