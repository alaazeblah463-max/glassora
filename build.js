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

/* ============ Frost noise ============ */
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

/* ============ Smart Logo Extractor (no distortion) ============ */
function extractLogo(iconImg) {
  const W = 512;
  const c = createCanvas(W, W);
  const ctx = c.getContext('2d');
  const side = Math.min(iconImg.width, iconImg.height);
  ctx.drawImage(iconImg,
    (iconImg.width - side) / 2, (iconImg.height - side) / 2, side, side,
    0, 0, W, W);
  const imgData = ctx.getImageData(0, 0, W, W);
  const d = imgData.data;
  const N = W * W;

  // 1) شفافية أصلية
  let transCnt = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 60) transCnt++;
  if (transCnt > N * 0.03) {
    const mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) mask[i] = d[i * 4 + 3] > 40 ? 1 : 0;
    return buildColoredGlyph(mask, W);
  }

  // 2) فحص الزوايا (هل الخلفية لون موحّد؟)
  const cornerPts = [];
  const cs = 14;
  for (const [cx, cy] of [[0,0],[W-cs,0],[0,W-cs],[W-cs,W-cs]]) {
    for (let y = cy; y < cy+cs; y += 2)
      for (let x = cx; x < cx+cs; x += 2) {
        const i = (y * W + x) * 4;
        cornerPts.push([d[i], d[i+1], d[i+2]]);
      }
  }
  const avg = [0,0,0];
  for (const p of cornerPts) { avg[0]+=p[0]; avg[1]+=p[1]; avg[2]+=p[2]; }
  avg[0]/=cornerPts.length; avg[1]/=cornerPts.length; avg[2]/=cornerPts.length;
  let spread = 0;
  for (const p of cornerPts) spread += Math.abs(p[0]-avg[0])+Math.abs(p[1]-avg[1])+Math.abs(p[2]-avg[2]);
  spread /= cornerPts.length;
  const uniformBg = spread < 55;

  let fgMask = new Uint8Array(N);

  if (uniformBg) {
    // Flood-fill من الحدود لإزالة الخلفية الخارجية فقط (يحافظ على الثقوب الداخلية)
    const bg = new Uint8Array(N);
    const q = new Int32Array(N);
    let qh = 0, qt = 0;
    const tol = 58;
    const isBg = i => {
      const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
      return Math.hypot(r-avg[0], g-avg[1], b-avg[2]) < tol;
    };
    const push = i => { if (!bg[i] && isBg(i)) { bg[i] = 1; q[qt++] = i; } };
    for (let x = 0; x < W; x++) { push(x); push((W-1)*W + x); }
    for (let y = 0; y < W; y++) { push(y*W); push(y*W + W-1); }
    while (qh < qt) {
      const idx = q[qh++];
      const x = idx % W, y = (idx / W) | 0;
      if (x > 0) push(idx - 1);
      if (x < W - 1) push(idx + 1);
      if (y > 0) push(idx - W);
      if (y < W - 1) push(idx + W);
    }
    for (let i = 0; i < N; i++) fgMask[i] = bg[i] ? 0 : 1;
  } else {
    // خلفية ملونة/متدرجة كاملة: استخرج الشعار الفاتح/الأبيض عبر التباين المحلي
    fgMask = extractLightLocal(d, W);
  }

  // 3) تحسين: إذا كان الـfg دائرة/شارة ملونة وفيها شعار أبيض بالداخل، استخرج الشعار الداخلي
  let countFg = 0; for (let i = 0; i < N; i++) countFg += fgMask[i];
  const ratioFg = countFg / N;

  if (ratioFg > 0.45) {
    const inner = extractLightInside(d, fgMask, W);
    let countIn = 0; for (let i = 0; i < N; i++) countIn += inner[i];
    const ratioIn = countIn / N;
    if (ratioIn > 0.015 && ratioIn < 0.45 && countIn / Math.max(1, countFg) < 0.65) {
      fgMask = inner;
    }
  }

  // إذا فشل الاستخراج تماماً -> جرب التباين المحلي
  countFg = 0; for (let i = 0; i < N; i++) countFg += fgMask[i];
  if (countFg / N < 0.012 || countFg / N > 0.78) {
    const alt = extractLightLocal(d, W);
    let altCnt = 0; for (let i = 0; i < N; i++) altCnt += alt[i];
    const altRatio = altCnt / N;
    if (altRatio >= 0.015 && altRatio <= 0.65) {
      fgMask = alt;
    } else {
      // Fallback: ميدالية فضية كاملة للأيقونة بدون تشويه
      return buildSilverMedallion(iconImg);
    }
  }

  // 4) تنظيف نقط مفردة دون نحت الخطوط
  const clean = new Uint8Array(N);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!fgMask[i]) continue;
      let nb = 0;
      if (x > 0) nb += fgMask[i-1];
      if (x < W-1) nb += fgMask[i+1];
      if (y > 0) nb += fgMask[i-W];
      if (y < W-1) nb += fgMask[i+W];
      clean[i] = nb >= 1 ? 1 : 0;
    }
  }

  return buildColoredGlyph(clean, W);
}

function extractLightLocal(d, W) {
  const N = W * W;
  // متوسط محلي عبر تصغير 32x32 ثم تكبيره
  const small = createCanvas(32, 32);
  const sctx = small.getContext('2d');
  const tmp = createCanvas(W, W);
  const tctx = tmp.getContext('2d');
  const id = tctx.createImageData(W, W);
  id.data.set(d); tctx.putImageData(id, 0, 0);
  sctx.imageSmoothingEnabled = true;
  sctx.drawImage(tmp, 0, 0, 32, 32);
  const blur = createCanvas(W, W);
  const bctx = blur.getContext('2d');
  bctx.imageSmoothingEnabled = true;
  bctx.drawImage(small, 0, 0, W, W);
  const bd = bctx.getImageData(0, 0, W, W).data;

  const mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
    const L = 0.299*r + 0.587*g + 0.114*b;
    const bL = 0.299*bd[i*4] + 0.587*bd[i*4+1] + 0.114*bd[i*4+2];
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
    const lowSat = (mx - mn) < 75;
    const isLight = (L > 178 && lowSat) || (L - bL > 32);
    mask[i] = isLight ? 1 : 0;
  }
  return mask;
}

function extractLightInside(d, fgMask, W) {
  const N = W * W;
  const mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!fgMask[i]) continue;
    const r=d[i*4], g=d[i*4+1], b=d[i*4+2];
    const L = 0.299*r + 0.587*g + 0.114*b;
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
    const isWhite = L > 168 && (mx - mn) < 85;
    mask[i] = isWhite ? 1 : 0;
  }
  return mask;
}

function bboxOf(mask, W) {
  let minX = W, minY = W, maxX = -1, maxY = -1;
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      if (mask[y * W + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function buildColoredGlyph(mask, W) {
  const bb = bboxOf(mask, W);
  if (!bb) return buildSilverMedallion(null);

  // قص حول الشعار فقط
  const crop = createCanvas(bb.w, bb.h);
  const cctx = crop.getContext('2d');
  const id = cctx.createImageData(bb.w, bb.h);
  for (let y = 0; y < bb.h; y++) {
    for (let x = 0; x < bb.w; x++) {
      const src = (y + bb.minY) * W + (x + bb.minX);
      const dst = (y * bb.w + x) * 4;
      const on = mask[src];
      id.data[dst] = 255;
      id.data[dst+1] = 255;
      id.data[dst+2] = 255;
      id.data[dst+3] = on ? 255 : 0;
    }
  }
  cctx.putImageData(id, 0, 0);

  // تلوين فضي + Puff مثل HTML
  const colored = createCanvas(bb.w, bb.h);
  const colCtx = colored.getContext('2d');
  colCtx.drawImage(crop, 0, 0);
  colCtx.globalCompositeOperation = 'source-in';
  const grad = colCtx.createLinearGradient(0, 0, 0, bb.h);
  grad.addColorStop(0.00, '#ffffff');
  grad.addColorStop(0.32, '#f9f9fd');
  grad.addColorStop(0.68, '#e6e5ee');
  grad.addColorStop(1.00, '#cac9d4');
  colCtx.fillStyle = grad;
  colCtx.fillRect(0, 0, bb.w, bb.h);

  colCtx.globalCompositeOperation = 'source-atop';
  const puff = colCtx.createLinearGradient(0, 0, 0, bb.h);
  puff.addColorStop(0.00, 'rgba(255, 255, 255, 0.74)');
  puff.addColorStop(0.26, 'rgba(255, 255, 255, 0.14)');
  puff.addColorStop(0.66, 'rgba(0, 0, 0, 0)');
  puff.addColorStop(1.00, 'rgba(20, 16, 28, 0.12)');
  colCtx.fillStyle = puff;
  colCtx.fillRect(0, 0, bb.w, bb.h);

  return colored;
}

function buildSilverMedallion(iconImg) {
  if (!iconImg) return null;
  const M = 512;
  const c = createCanvas(M, M);
  const ctx = c.getContext('2d');
  const side = Math.min(iconImg.width, iconImg.height);
  ctx.drawImage(iconImg,
    (iconImg.width - side) / 2, (iconImg.height - side) / 2, side, side,
    0, 0, M, M);
  const id = ctx.getImageData(0, 0, M, M);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];
    const s = Math.max(45, Math.min(255, (L - 128) * 1.12 + 175));
    d[i] = Math.min(255, s + 4);
    d[i+1] = Math.min(255, s + 2);
    d[i+2] = s;
  }
  ctx.putImageData(id, 0, 0);
  // قص مربع مستدير
  const out = createCanvas(M, M);
  const octx = out.getContext('2d');
  const r = M * 0.225;
  octx.beginPath();
  octx.moveTo(r,0); octx.lineTo(M-r,0); octx.quadraticCurveTo(M,0,M,r);
  octx.lineTo(M,M-r); octx.quadraticCurveTo(M,M,M-r,M);
  octx.lineTo(r,M); octx.quadraticCurveTo(0,M,0,M-r);
  octx.lineTo(0,r); octx.quadraticCurveTo(0,0,r,0);
  octx.closePath();
  octx.clip();
  octx.drawImage(c, 0, 0);
  return out;
}

/* ============ Glass Engine (EXACT HTML Less Gray) ============ */
function renderSubtleGlass(glyphCanvas) {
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

  // أ) غشاء زجاجي فاتح شفاف (نفس أرقام HTML المعتمد)
  const body = ctx.createLinearGradient(cx, cy - b, cx, cy + b);
  body.addColorStop(0.00, 'rgba(235, 233, 244, 0.22)');
  body.addColorStop(0.25, 'rgba(205, 202, 216, 0.14)');
  body.addColorStop(0.55, 'rgba(175, 172, 188, 0.09)');
  body.addColorStop(0.82, 'rgba(155, 152, 168, 0.11)');
  body.addColorStop(1.00, 'rgba(225, 223, 236, 0.18)');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, S, S);

  // ب) إضاءة علوية خطية
  const topMist = ctx.createLinearGradient(cx, cy - b, cx, cy + b * 0.16);
  topMist.addColorStop(0.00, 'rgba(255, 255, 255, 0.16)');
  topMist.addColorStop(0.36, 'rgba(255, 255, 255, 0.04)');
  topMist.addColorStop(1.00, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topMist;
  ctx.fillRect(0, 0, S, S);

  // ج) عمق سفلي
  const botShade = ctx.createLinearGradient(cx, cy + b * 0.50, cx, cy + b);
  botShade.addColorStop(0.00, 'rgba(20, 16, 28, 0)');
  botShade.addColorStop(0.85, 'rgba(20, 16, 28, 0.03)');
  botShade.addColorStop(1.00, 'rgba(255, 255, 255, 0.14)');
  ctx.fillStyle = botShade;
  ctx.fillRect(0, cy + b * 0.50, S, b * 0.50);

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

  ctx.restore(); // نهاية القص

  // 3) الحافة الخارجية الشعرية
  superellipsePath(ctx, cx, cy, a - 2, b - 2, n);
  const outerRim = ctx.createLinearGradient(cx - a, cy - b, cx + a, cy + b);
  outerRim.addColorStop(0.00, 'rgba(255, 255, 255, 0.86)');
  outerRim.addColorStop(0.30, 'rgba(248, 246, 255, 0.42)');
  outerRim.addColorStop(0.65, 'rgba(225, 223, 235, 0.22)');
  outerRim.addColorStop(1.00, 'rgba(255, 255, 255, 0.50)');
  ctx.strokeStyle = outerRim; ctx.lineWidth = 3.5; ctx.stroke();

  // 4) الشعار الفضي في المنتصف
  if (glyphCanvas) {
    const maxSize = Math.round(S * 0.54);
    const ratio = glyphCanvas.width / glyphCanvas.height;
    let gw, gh;
    if (ratio >= 1) { gw = maxSize; gh = Math.round(maxSize / ratio); }
    else { gh = maxSize; gw = Math.round(maxSize * ratio); }

    // إذا كانت ميدالية (قريبة مربع) اجعلها 0.56
    if (glyphCanvas.width === glyphCanvas.height) { gw = gh = Math.round(S * 0.56); }

    const gx = Math.round((S - gw) / 2);
    const gy = Math.round((S - gh) / 2);

    // ظل مثل HTML
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    ctx.drawImage(glyphCanvas, gx, gy, gw, gh);
    ctx.restore();

    ctx.drawImage(glyphCanvas, gx, gy, gw, gh);
  }

  // تصغير ناعم
  const out = createCanvas(OUT_SIZE, OUT_SIZE);
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(canvas, 0, 0, OUT_SIZE, OUT_SIZE);
  return out;
}

/* ============ iTunes Fetch ============ */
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

  const glyph = extractLogo(img) || buildSilverMedallion(img);
  const canvas = renderSubtleGlass(glyph);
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
  const canvas = createCanvas(cols * cell, rows * cell);
  const ctx = canvas.getContext('2d');
  // خلفية مطابقة لـ phone-box
  ctx.fillStyle = '#0c080c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const g1 = ctx.createRadialGradient(canvas.width * 0.7, canvas.height * 0.1, 10, canvas.width * 0.7, canvas.height * 0.1, canvas.width * 0.7);
  g1.addColorStop(0, 'rgba(88, 56, 69, 0.95)');
  g1.addColorStop(1, 'rgba(88, 56, 69, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const g2 = ctx.createRadialGradient(canvas.width * 0.2, canvas.height * 0.8, 10, canvas.width * 0.2, canvas.height * 0.8, canvas.width * 0.6);
  g2.addColorStop(0, 'rgba(58, 37, 48, 0.85)');
  g2.addColorStop(1, 'rgba(58, 37, 48, 0)');
  ctx.fillStyle = g2;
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
