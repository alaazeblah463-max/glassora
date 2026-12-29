import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createWriteStream } from 'node:fs';
import archiver from 'archiver';

const APP_TARGET = Number(process.env.APP_TARGET || 200);
const GAME_TARGET = Number(process.env.GAME_TARGET || 200);
const SIZE = Number(process.env.OUT_SIZE || 512);
const COUNTRY = (process.env.COUNTRY || 'us').toLowerCase();
const OUT = 'output';
const PREVIEWS = 'previews';
const API = 'https://itunes.apple.com/search';

const APP_TERMS = [
  'social','messaging','photo editor','video editor','music','streaming','productivity',
  'email','calendar','notes','finance','banking','shopping','weather','navigation',
  'fitness','health','education','language learning','news','travel','food','camera',
  'cloud storage','password manager','browser','books','podcast','design','utilities',
  'maps','documents','scanner','meditation','fitness tracker','wallet','business'
];
const GAME_TERMS = [
  'popular games','puzzle games','action games','adventure games','racing games',
  'simulation games','strategy games','role playing games','casual games','sports games',
  'board games','card games','word games','arcade games','music games','kids games',
  'multiplayer games','offline games','football games','car games','cooking games',
  'match 3 games','shooter games','platform games','casino games'
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const safeName = s => String(s || 'app').normalize('NFKD')
  .replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 70) || 'app';

async function searchApple(term, country) {
  const url = new URL(API);
  url.search = new URLSearchParams({
    term, country, entity: 'software', limit: '200'
  }).toString();
  const response = await fetch(url, {
    headers: { 'User-Agent': 'GLASSORA-Icon-Collector/1.0' },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error(`Apple Search API ${response.status}`);
  const data = await response.json();
  return Array.isArray(data.results) ? data.results : [];
}

async function collect(target, kind) {
  const terms = kind === 'games' ? GAME_TERMS : APP_TERMS;
  const found = new Map();
  const countries = [...new Set([COUNTRY, 'gb', 'ca', 'au'])];

  for (const country of countries) {
    for (const term of terms) {
      if (found.size >= target) break;
      try {
        const results = await searchApple(term, country);
        for (const item of results) {
          const id = item.trackId;
          const iconUrl = item.artworkUrl512 || item.artworkUrl100 || item.artworkUrl60;
          if (!id || !iconUrl || found.has(String(id))) continue;

          const isGame = item.primaryGenreName === 'Games' ||
            (Array.isArray(item.genreIds) && item.genreIds.includes('6014'));
          if (kind === 'games' ? !isGame : isGame) continue;

          found.set(String(id), {
            id: String(id),
            name: item.trackName || `App_${id}`,
            developer: item.artistName || '',
            category: item.primaryGenreName || '',
            bundleId: item.bundleId || '',
            storeUrl: item.trackViewUrl || '',
            iconUrl,
            country,
            kind
          });
          if (found.size >= target) break;
        }
      } catch (error) {
        console.warn(`⚠ API search failed (${country}/${term}): ${error.message}`);
      }
      console.log(`🔎 ${kind}: ${found.size}/${target} | ${country} | ${term}`);
      await sleep(450);
    }
    if (found.size >= target) break;
  }
  return [...found.values()];
}

function makeGlass(size) {
  const c = createCanvas(size, size);
  const x = c.getContext('2d');
  const r = size * 0.22;
  x.save();
  x.shadowColor = 'rgba(0,0,0,.28)';
  x.shadowBlur = size * .035;
  x.shadowOffsetY = size * .018;
  x.beginPath();
  x.roundRect(size*.035, size*.035, size*.93, size*.93, r);
  const body = x.createLinearGradient(0, 0, 0, size);
  body.addColorStop(0, 'rgba(235,237,245,.29)');
  body.addColorStop(.48, 'rgba(145,151,168,.16)');
  body.addColorStop(1, 'rgba(65,70,85,.30)');
  x.fillStyle = body;
  x.fill();
  x.restore();

  x.save();
  x.beginPath();
  x.roundRect(size*.035, size*.035, size*.93, size*.93, r);
  x.clip();
  const shine = x.createLinearGradient(0, 0, size, size);
  shine.addColorStop(0, 'rgba(255,255,255,.27)');
  shine.addColorStop(.32, 'rgba(255,255,255,.035)');
  shine.addColorStop(1, 'rgba(255,255,255,.10)');
  x.fillStyle = shine;
  x.fillRect(0, 0, size, size);
  x.restore();

  x.beginPath();
  x.roundRect(size*.045, size*.045, size*.91, size*.91, r*.94);
  x.strokeStyle = 'rgba(255,255,255,.48)';
  x.lineWidth = Math.max(2, size*.008);
  x.stroke();
  x.beginPath();
  x.roundRect(size*.065, size*.065, size*.87, size*.87, r*.84);
  x.strokeStyle = 'rgba(255,255,255,.13)';
  x.lineWidth = Math.max(1, size*.004);
  x.stroke();
  return c;
}

// Removes only edge-connected pixels similar to the sampled corner background.
// Complex full-bleed logos may retain their background; those are flagged in the manifest.
async function makeSilverLogo(bytes) {
  const png = await sharp(bytes).resize(512, 512, { fit: 'contain' })
    .ensureAlpha().png().toBuffer();
  const image = await loadImage(png);
  const src = createCanvas(512, 512);
  const sctx = src.getContext('2d');
  sctx.drawImage(image, 0, 0, 512, 512);
  const imageData = sctx.getImageData(0, 0, 512, 512);
  const d = imageData.data;
  const samples = [];
  for (const [x,y] of [[2,2],[509,2],[2,509],[509,509],[256,2],[256,509],[2,256],[509,256]]) {
    const i = (y*512+x)*4; samples.push([d[i],d[i+1],d[i+2]]);
  }
  const bg = [0,1,2].map(k => samples.map(v=>v[k]).sort((a,b)=>a-b)[Math.floor(samples.length/2)]);
  const visited = new Uint8Array(512*512);
  const queue = new Int32Array(512*512);
  let head=0, tail=0;
  const similar = idx => {
    const i=idx*4;
    const dr=d[i]-bg[0], dg=d[i+1]-bg[1], db=d[i+2]-bg[2];
    return Math.sqrt(dr*dr+dg*dg+db*db) < 46;
  };
  const add = idx => { if (idx>=0 && idx<512*512 && !visited[idx] && similar(idx)) {visited[idx]=1;queue[tail++]=idx;} };
  for(let k=0;k<512;k++){add(k);add(511*512+k);add(k*512);add(k*512+511);}
  while(head<tail){
    const p=queue[head++], x=p%512, y=(p/512)|0;
    const i=p*4; d[i+3]=0;
    if(x>0)add(p-1); if(x<511)add(p+1); if(y>0)add(p-512); if(y<511)add(p+512);
  }
  let minX=512,minY=512,maxX=-1,maxY=-1,opaque=0;
  for(let y=0;y<512;y++) for(let x=0;x<512;x++){
    const a=d[(y*512+x)*4+3];
    if(a>16){opaque++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  }
  const ratio=opaque/(512*512);
  let fallback=false;
  if(maxX<0 || ratio<0.025 || ratio>0.94){
    fallback=true;
    // Preserve the original icon artwork as a monochrome silhouette when background
    // removal would destroy most of the logo.
    sctx.drawImage(image,0,0,512,512);
    const raw=sctx.getImageData(0,0,512,512);
    for(let i=0;i<raw.data.length;i+=4){
      const lum=0.2126*raw.data[i]+0.7152*raw.data[i+1]+0.0722*raw.data[i+2];
      raw.data[i]=raw.data[i+1]=raw.data[i+2]=lum;
    }
    sctx.putImageData(raw,0,0);
    minX=0;minY=0;maxX=511;maxY=511;
  }
  const logo=createCanvas(512,512), lctx=logo.getContext('2d');
  const out=lctx.createImageData(512,512);
  for(let i=0;i<d.length;i+=4){
    const a=d[i+3];
    out.data[i]=255; out.data[i+1]=255; out.data[i+2]=255; out.data[i+3]=a;
  }
  lctx.putImageData(out,0,0);
  return { canvas: logo, fallback, bounds: {minX,minY,maxX,maxY} };
}

async function renderOne(app, folder) {
  const response = await fetch(app.iconUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 GLASSORA' },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error(`Icon HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 500) throw new Error('Icon image too small');

  const {canvas: logo, fallback} = await makeSilverLogo(bytes);
  const out = makeGlass(SIZE);
  const ctx = out.getContext('2d');
  const max = SIZE * .60;
  const scale = Math.min(max / logo.width, max / logo.height);
  const w=logo.width*scale, h=logo.height*scale;
  const x=(SIZE-w)/2, y=(SIZE-h)/2;

  const metallic = createCanvas(512, 512);
  const mctx = metallic.getContext('2d');
  mctx.drawImage(logo, 0, 0);
  mctx.globalCompositeOperation = 'source-in';
  const metal = mctx.createLinearGradient(0, 0, 0, 512);
  metal.addColorStop(0, '#ffffff');
  metal.addColorStop(.30, '#f2f3f6');
  metal.addColorStop(.68, '#c7cad2');
  metal.addColorStop(1, '#858b98');
  mctx.fillStyle = metal;
  mctx.fillRect(0, 0, 512, 512);
  ctx.save();
  ctx.shadowColor='rgba(0,0,0,.42)';
  ctx.shadowBlur=SIZE*.025;
  ctx.shadowOffsetY=SIZE*.012;
  ctx.drawImage(metallic,x,y,w,h);
  ctx.restore();

  const filename = `${safeName(app.name)}_${app.id}.png`;
  const target = path.join(OUT, folder, filename);
  await fs.mkdir(path.dirname(target), {recursive:true});
  await fs.writeFile(target, out.toBuffer('image/png'));
  return { ...app, file: `${folder}/${filename}`, backgroundRemovalFallback: fallback };
}

async function buildContactSheet(items, file) {
  if (!items.length) return;
  const cell=128, cols=10, rows=Math.ceil(items.length/cols);
  const sheet=createCanvas(cols*cell,rows*cell);
  const ctx=sheet.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,sheet.width,sheet.height);
  bg.addColorStop(0,'#111827'); bg.addColorStop(1,'#26334d');
  ctx.fillStyle=bg; ctx.fillRect(0,0,sheet.width,sheet.height);
  for(let i=0;i<items.length;i++){
    try{
      const img=await loadImage(path.join(OUT,items[i].file));
      ctx.drawImage(img,(i%cols)*cell+5,Math.floor(i/cols)*cell+5,cell-10,cell-10);
    }catch{}
  }
  await fs.mkdir(PREVIEWS,{recursive:true});
  await fs.writeFile(file,sheet.toBuffer('image/jpeg',88));
}

async function zipOutput() {
  await new Promise((resolve,reject)=>{
    const output=createWriteStream('glassora_400_apple_icons.zip');
    const archive=archiver('zip',{zlib:{level:6}});
    output.on('close',resolve); archive.on('error',reject);
    archive.pipe(output); archive.directory(OUT,false);
    archive.file('manifest.json',{name:'manifest.json'});
    archive.finalize();
  });
}

async function main(){
  await fs.mkdir(OUT,{recursive:true});
  console.log(`GLASSORA Apple API build: ${APP_TARGET} apps + ${GAME_TARGET} games`);
  const apps=await collect(APP_TARGET,'apps');
  const games=await collect(GAME_TARGET,'games');
  const manifest={generatedAt:new Date().toISOString(),source:'Apple iTunes Search API',
    requested:{apps:APP_TARGET,games:GAME_TARGET},collected:{apps:apps.length,games:games.length},
    note:'Only records returned by Apple Search API are included. Some icons may retain their original full-bleed background when safe background removal is not possible.',
    items:[]};

  for(const [list,folder] of [[apps,'apple_apps'],[games,'apple_games']]){
    let done=0,failed=0;
    for(const app of list){
      try{
        const item=await renderOne(app,folder);
        manifest.items.push(item); done++;
        console.log(`✓ ${folder} ${done}/${list.length}: ${app.name}`);
      }catch(e){failed++;console.warn(`✗ ${app.name}: ${e.message}`);}
    }
    console.log(`${folder}: rendered=${done}, failed=${failed}`);
  }

  await fs.writeFile('manifest.json',JSON.stringify(manifest,null,2));
  const appItems=manifest.items.filter(x=>x.kind==='apps');
  const gameItems=manifest.items.filter(x=>x.kind==='games');
  await buildContactSheet(appItems,'previews/apple_apps.jpg');
  await buildContactSheet(gameItems,'previews/apple_games.jpg');
  await zipOutput();
  console.log(`DONE: ${manifest.items.length} icons. ZIP: glassora_400_apple_icons.zip`);
  console.log(`Apps ${appItems.length}/${APP_TARGET}; Games ${gameItems.length}/${GAME_TARGET}`);
}
main().catch(e=>{console.error(e);process.exit(1);});
