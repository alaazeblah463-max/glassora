import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import archiver from 'archiver';
import { createWriteStream } from 'node:fs';

const APP_TARGET = Math.max(1, Number(process.env.APP_TARGET || 200));
const GAME_TARGET = Math.max(1, Number(process.env.GAME_TARGET || 200));
const SIZE = Math.max(256, Number(process.env.OUT_SIZE || 512));
const COUNTRY = process.env.COUNTRY || 'us';
const ROOT = 'glassora_v14_output';
const APP_DIR = path.join(ROOT, 'apple_apps');
const GAME_DIR = path.join(ROOT, 'apple_games');
const PREVIEW_DIR = path.join(ROOT, 'previews');
const USER_AGENT = 'GLASSORA-Icon-Collector/14.0 (Apple Search API)';

const APP_TERMS = [
  'Apple','Safari','Apple Music','Apple TV','Pages','Numbers','Keynote','GarageBand','iMovie','Apple Books',
  'social','messaging','photo editor','video editor','music player','podcast','weather','calendar','notes','fitness',
  'navigation','maps','shopping','banking','finance','education','language learning','productivity','email','browser',
  'camera','scanner','health','travel','food delivery','news','streaming','cloud storage','password manager','VPN',
  'design','drawing','office','document','translator','dictionary','meditation','sports','recipe','audiobook'
];
const GAME_TERMS = [
  'game','puzzle game','racing game','action game','adventure game','role playing game','strategy game',
  'simulation game','arcade game','sports game','football game','basketball game','card game','board game',
  'word game','casual game','multiplayer game','shooter game','platform game','music game','casino game'
];

const FIRST_PARTY = new Set([
  'GarageBand','iMovie','Keynote','Numbers','Pages','Apple Store','Apple Music','Apple TV','Apple Books',
  'Apple Podcasts','Apple Support','TestFlight','Clips','Shazam','Apple Developer','Apple Sports'
].map(x => x.toLowerCase()));

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function searchApple(term, entity='software') {
  const url = new URL('https://itunes.apple.com/search');
  url.search = new URLSearchParams({term, country: COUNTRY, entity, limit: '200'}).toString();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, {headers: {'User-Agent': USER_AGENT}});
      if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.results) ? data.results : [];
    } catch { await sleep(1000 * (attempt + 1)); }
  }
  return [];
}

function normalizeRecord(a, group) {
  const id = a.trackId;
  const artwork = a.artworkUrl512 || a.artworkUrl100 || a.artworkUrl60;
  if (!id || !artwork || !a.trackName) return null;
  return {
    id: String(id), name: a.trackName, developer: a.artistName || '',
    bundleId: a.bundleId || '', genre: a.primaryGenreName || '', genreId: a.primaryGenreId ?? null,
    storeUrl: a.trackViewUrl || '', artworkUrl: artwork.replace(/\d+x\d+bb\.(jpg|png)/i, '512x512bb.$1'),
    source: 'Apple iTunes Search API', group,
    isAppleFirstParty: FIRST_PARTY.has(String(a.trackName).toLowerCase())
  };
}

async function collectGroup(terms, target, group) {
  const found = new Map();
  console.log(`\n[COLLECT] ${group}: target ${target}`);
  for (const term of terms) {
    if (found.size >= target) break;
    const results = await searchApple(term);
    for (const a of results) {
      const isGame = Number(a.primaryGenreId) === 6014 || String(a.primaryGenreName || '').toLowerCase() === 'games';
      if (group === 'apple_games' && !isGame) continue;
      if (group === 'apple_apps' && isGame) continue;
      const rec = normalizeRecord(a, group);
      if (rec && !found.has(rec.id)) found.set(rec.id, rec);
      if (found.size >= target) break;
    }
    console.log(`  term="${term}" -> ${found.size}/${target}`);
    await sleep(350);
  }
  return [...found.values()].slice(0, target);
}

function glassSvg(size) {
  const r = Math.round(size * 0.225);
  return Buffer.from(`<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="glass" x1="0" y1="0" x2="0.9" y2="1"><stop stop-color="#e8eaf0" stop-opacity=".28"/><stop offset=".42" stop-color="#858b98" stop-opacity=".19"/><stop offset="1" stop-color="#252a35" stop-opacity=".48"/></linearGradient>
      <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".25"/><stop offset=".48" stop-color="#fff" stop-opacity=".025"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${size*.012}"/></filter>
    </defs>
    <rect x="${size*.025}" y="${size*.03+size*.012}" width="${size*.95}" height="${size*.94}" rx="${r}" fill="#000" opacity=".42" filter="url(#shadow)"/>
    <rect x="${size*.025}" y="${size*.025}" width="${size*.95}" height="${size*.94}" rx="${r}" fill="url(#glass)" stroke="#f4f5fa" stroke-opacity=".32" stroke-width="${size*.009}"/>
    <rect x="${size*.04}" y="${size*.04}" width="${size*.92}" height="${size*.91}" rx="${r*.92}" fill="url(#shine)"/>
    <path d="M ${size*.13} ${size*.075} Q ${size*.5} ${size*.005} ${size*.87} ${size*.075}" fill="none" stroke="#fff" stroke-opacity=".24" stroke-width="${size*.009}" stroke-linecap="round"/>
    <rect x="${size*.035}" y="${size*.035}" width="${size*.93}" height="${size*.93}" rx="${r*.98}" fill="none" stroke="#fff" stroke-opacity=".10" stroke-width="${size*.004}"/>
  </svg>`);
}

async function download(url) {
  const res = await fetch(url, {headers: {'User-Agent': USER_AGENT}});
  if (!res.ok) throw new Error(`image HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 300) throw new Error('image too small');
  return buf;
}

async function renderOne(rec, dir) {
  const file = path.join(dir, `${rec.id}.png`);
  try {
    const original = await download(rec.artworkUrl);
    // Preserve the complete original artwork. No corner-colour flood fill and no destructive background removal.
    // Convert the complete image to a restrained silver/gray treatment, then place it on the GLASSORA glass tile.
    const artSize = Math.round(SIZE * 0.70);
    const art = await sharp(original, {failOn: 'none'})
      .rotate().resize(artSize, artSize, {fit: 'contain', background: {r:0,g:0,b:0,alpha:0}})
      .flatten({background: '#555861'}).greyscale().normalize().modulate({brightness: 1.18, saturation: 0})
      .tint({r: 226, g: 228, b: 234}).png().toBuffer();
    const artMeta = await sharp(art).metadata();
    const left = Math.round((SIZE - artMeta.width) / 2);
    const top = Math.round((SIZE - artMeta.height) / 2);
    const tile = glassSvg(SIZE);
    await sharp(tile).composite([{input: art, left, top, blend: 'screen'}]).png().toFile(file);
    return {ok:true, file};
  } catch (e) {
    return {ok:false, error:String(e.message || e)};
  }
}

async function makeContactSheet(records, dir, outFile, cols=8) {
  const files = records.map(r => path.join(dir, `${r.id}.png`)).filter(f => fsSyncExists(f));
  if (!files.length) return;
  const thumb = 112, gap = 12, rows = Math.ceil(files.length / cols);
  const composites = [];
  for (let i=0;i<files.length;i++) {
    const input = await sharp(files[i]).resize(thumb,thumb).png().toBuffer();
    composites.push({input,left:gap+(i%cols)*(thumb+gap),top:gap+Math.floor(i/cols)*(thumb+gap)});
  }
  await sharp({create:{width:gap+cols*(thumb+gap),height:gap+rows*(thumb+gap),channels:3,background:'#11141b'}})
    .composite(composites).jpeg({quality:88}).toFile(outFile);
}
function fsSyncExists(p) { try { return requireExists(p); } catch { return false; } }
import { existsSync as requireExists } from 'node:fs';

async function processGroup(records, dir, label) {
  await fs.mkdir(dir, {recursive:true});
  let ok=0, fail=0;
  const failures=[];
  for (let i=0;i<records.length;i++) {
    const r = await renderOne(records[i], dir);
    if (r.ok) ok++; else { fail++; failures.push({id:records[i].id,name:records[i].name,error:r.error}); }
    if ((i+1)%20===0 || i+1===records.length) console.log(`[RENDER] ${label} ${i+1}/${records.length} ok=${ok} fail=${fail}`);
    await sleep(60);
  }
  return {ok,fail,failures};
}

async function zipOutput() {
  await new Promise((resolve,reject)=>{
    const out=createWriteStream('glassora_apple_v14.zip');
    const arc=archiver('zip',{zlib:{level:6}});
    out.on('close',resolve); arc.on('error',reject); arc.pipe(out); arc.directory(ROOT,false); arc.file('manifest.json',{name:'manifest.json'}); arc.finalize();
  });
}

async function main() {
  await fs.rm(ROOT,{recursive:true,force:true});
  await fs.mkdir(APP_DIR,{recursive:true}); await fs.mkdir(GAME_DIR,{recursive:true}); await fs.mkdir(PREVIEW_DIR,{recursive:true});
  const apps = await collectGroup(APP_TERMS,APP_TARGET,'apple_apps');
  const games = await collectGroup(GAME_TERMS,GAME_TARGET,'apple_games');
  const appResult = await processGroup(apps,APP_DIR,'Apple Apps');
  const gameResult = await processGroup(games,GAME_DIR,'Apple Games');
  await makeContactSheet(apps.filter(r=>requireExists(path.join(APP_DIR,`${r.id}.png`))),APP_DIR,path.join(PREVIEW_DIR,'apple_apps.jpg'));
  await makeContactSheet(games.filter(r=>requireExists(path.join(GAME_DIR,`${r.id}.png`))),GAME_DIR,path.join(PREVIEW_DIR,'apple_games.jpg'));
  const manifest={engine:'GLASSORA ENGINE V14',createdAt:new Date().toISOString(),source:'Apple iTunes Search API',country:COUNTRY,design:{mode:'non-destructive grayscale/silver transformation',backgroundRemoval:false,sourceArtworkPreserved:true},targets:{apps:APP_TARGET,games:GAME_TARGET},counts:{appsFetched:apps.length,gamesFetched:games.length,appsRendered:appResult.ok,gamesRendered:gameResult.ok,failed:appResult.fail+gameResult.fail},items:[...apps,...games].map(r=>({...r,output:`${r.group}/${r.id}.png`})),failures:[...appResult.failures,...gameResult.failures]};
  await fs.writeFile('manifest.json',JSON.stringify(manifest,null,2));
  await zipOutput();
  console.log('\n=== GLASSORA V14 COMPLETE ===');
  console.log(JSON.stringify(manifest.counts,null,2));
  console.log('Artifact: glassora_apple_v14.zip');
}
main().catch(e=>{console.error(e);process.exit(1)});
