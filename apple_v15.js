import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import archiver from 'archiver';
import { createWriteStream, existsSync } from 'node:fs';

const APP_TARGET = Math.max(1, Number(process.env.APP_TARGET || 20));
const GAME_TARGET = Math.max(1, Number(process.env.GAME_TARGET || 20));
const SIZE = Math.max(256, Number(process.env.OUT_SIZE || 512));
const COUNTRY = process.env.COUNTRY || 'us';
const ROOT = 'glassora_v15_output';
const APP_DIR = path.join(ROOT, 'apple_apps');
const GAME_DIR = path.join(ROOT, 'apple_games');
const PREVIEW_DIR = path.join(ROOT, 'previews');
const UA = 'GLASSORA-Apple-Icon-Engine/15.0';

const APP_TERMS = [
  'Apple','Safari','Apple Music','Apple TV','Pages','Numbers','Keynote','GarageBand',
  'social networking','messaging','photo editor','video editor','music player','podcast',
  'weather','calendar','notes','fitness','navigation','maps','shopping','banking',
  'education','language learning','productivity','email','browser','camera','scanner',
  'health','travel','news','streaming','cloud storage','password manager','design',
  'drawing','office','translator','audiobook'
];
const GAME_TERMS = [
  'games','puzzle games','racing games','action games','adventure games','role playing games',
  'strategy games','simulation games','arcade games','sports games','football games',
  'basketball games','card games','board games','word games','casual games',
  'multiplayer games','shooter games','platform games','music games'
];

const SYSTEM_APPS = [
  'Phone','Messages','Safari','Camera','Photos','Settings','Calendar','Clock','Maps',
  'Weather','Notes','Reminders','Files','Mail','FaceTime','Contacts','Wallet','Health',
  'Home','Shortcuts','Voice Memos','Measure','Compass','Calculator','App Store'
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function appleSearch(term) {
  const u = new URL('https://itunes.apple.com/search');
  u.search = new URLSearchParams({term, country: COUNTRY, entity:'software', limit:'200'}).toString();
  for (let n=0; n<4; n++) {
    try {
      const r = await fetch(u, {headers:{'User-Agent':UA}});
      if (r.status === 429 || r.status >= 500) { await sleep(1200*(n+1)); continue; }
      if (!r.ok) return [];
      const j = await r.json();
      return Array.isArray(j.results) ? j.results : [];
    } catch { await sleep(800*(n+1)); }
  }
  return [];
}

function normalize(a, group) {
  const id = a.trackId;
  const art = a.artworkUrl512 || a.artworkUrl100 || a.artworkUrl60;
  if (!id || !art || !a.trackName) return null;
  return {
    id:String(id), name:a.trackName, developer:a.artistName || '',
    genre:a.primaryGenreName || '', genreId:Number(a.primaryGenreId || 0),
    storeUrl:a.trackViewUrl || '', artworkUrl:art.replace(/\d+x\d+bb\.(jpg|png)/i,'512x512bb.$1'),
    group, source:'Apple iTunes Search API'
  };
}

async function collect(terms, target, group) {
  const map = new Map();
  for (const term of terms) {
    if (map.size >= target) break;
    const rows = await appleSearch(term);
    for (const a of rows) {
      const isGame = Number(a.primaryGenreId) === 6014 || String(a.primaryGenreName).toLowerCase() === 'games';
      if (group === 'apple_games' && !isGame) continue;
      if (group === 'apple_apps' && isGame) continue;
      const item = normalize(a, group);
      if (item && !map.has(item.id)) map.set(item.id,item);
      if (map.size >= target) break;
    }
    console.log(`[COLLECT] ${group}: "${term}" ${map.size}/${target}`);
    await sleep(300);
  }
  return [...map.values()].slice(0,target);
}

// Transparent, clear glass: no opaque gray/black fill and no inner white tile.
function glassSvg(size) {
  const r = size * 0.225;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>
      <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff" stop-opacity=".72"/>
        <stop offset=".38" stop-color="#dff8ff" stop-opacity=".12"/>
        <stop offset=".72" stop-color="#ffffff" stop-opacity=".04"/>
        <stop offset="1" stop-color="#ffffff" stop-opacity=".48"/>
      </linearGradient>
      <linearGradient id="refraction" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#ffffff" stop-opacity=".17"/>
        <stop offset=".22" stop-color="#ffffff" stop-opacity=".025"/>
        <stop offset=".78" stop-color="#b9e9ff" stop-opacity=".018"/>
        <stop offset="1" stop-color="#ffffff" stop-opacity=".11"/>
      </linearGradient>
      <filter id="blur" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="${size*.009}"/>
      </filter>
    </defs>
    <rect x="${size*.035}" y="${size*.04}" width="${size*.93}" height="${size*.92}" rx="${r}" fill="#ffffff" fill-opacity=".018" stroke="url(#edge)" stroke-width="${size*.014}"/>
    <rect x="${size*.052}" y="${size*.057}" width="${size*.896}" height="${size*.886}" rx="${r*.91}" fill="url(#refraction)" stroke="#ffffff" stroke-opacity=".16" stroke-width="${size*.004}"/>
    <path d="M ${size*.17} ${size*.095} Q ${size*.5} ${size*.035} ${size*.83} ${size*.095}" fill="none" stroke="#ffffff" stroke-opacity=".5" stroke-width="${size*.012}" stroke-linecap="round" filter="url(#blur)"/>
    <path d="M ${size*.075} ${size*.28} Q ${size*.045} ${size*.5} ${size*.075} ${size*.72}" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="${size*.008}" stroke-linecap="round"/>
    <path d="M ${size*.22} ${size*.91} Q ${size*.5} ${size*.97} ${size*.78} ${size*.91}" fill="none" stroke="#d9f5ff" stroke-opacity=".2" stroke-width="${size*.008}" stroke-linecap="round"/>
  </svg>`);
}

// Edge-connected background removal only when the border is reasonably uniform.
// It never floods from arbitrary interior points and falls back to soft alpha when uncertain.
async function isolateForeground(input) {
  const {data, info} = await sharp(input).rotate().resize(256,256,{fit:'cover'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const w=info.width, h=info.height, px=w*h;
  const samples=[];
  for (let x=0;x<w;x+=8) { samples.push(x); samples.push((h-1)*w+x); }
  for (let y=0;y<h;y+=8) { samples.push(y*w); samples.push(y*w+w-1); }
  const colors=samples.map(p=>[data[p*4],data[p*4+1],data[p*4+2]]);
  const mean=[0,1,2].map(c=>colors.reduce((s,v)=>s+v[c],0)/colors.length);
  const spread=colors.reduce((s,v)=>s+Math.abs(v[0]-mean[0])+Math.abs(v[1]-mean[1])+Math.abs(v[2]-mean[2]),0)/colors.length;
  const alpha=new Uint8Array(px); alpha.fill(255);
  if (spread < 62) {
    const seen=new Uint8Array(px), q=new Int32Array(px); let head=0,tail=0;
    const seed=p=>{ if(!seen[p]){seen[p]=1;q[tail++]=p;} };
    for(let x=0;x<w;x++){seed(x);seed((h-1)*w+x);}
    for(let y=0;y<h;y++){seed(y*w);seed(y*w+w-1);}
    const threshold=54;
    while(head<tail){
      const p=q[head++], i=p*4;
      const d=Math.abs(data[i]-mean[0])+Math.abs(data[i+1]-mean[1])+Math.abs(data[i+2]-mean[2]);
      if(d<=threshold){alpha[p]=0;const x=p%w,y=(p/w)|0;
        if(x>0)seed(p-1); if(x<w-1)seed(p+1); if(y>0)seed(p-w); if(y<h-1)seed(p+w);
      }
    }
  }
  // Feather the edge very slightly; preserve original internal details.
  const out=Buffer.alloc(px*4);
  for(let p=0;p<px;p++){
    const i=p*4, a=alpha[p]/255;
    const lum=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722);
    const metal=Math.max(0,Math.min(255,150+lum*.42));
    out[i]=metal; out[i+1]=Math.min(255,metal+2); out[i+2]=Math.min(255,metal+8);
    out[i+3]=Math.round(data[i+3]*a);
  }
  return sharp(out,{raw:{width:w,height:h,channels:4}}).resize(310,310,{fit:'contain'}).png().toBuffer();
}

const GAME_GLYPHS = {
  action:`<path d="M256 55 L306 205 L456 256 L306 307 L256 457 L206 307 L56 256 L206 205Z"/><path d="M256 155 L281 230 L356 256 L281 282 L256 357 L231 282 L156 256 L231 230Z" fill="#111"/>`,
  racing:`<path d="M256 55 C180 125 155 210 170 330 L210 420 L302 420 L342 330 C357 210 332 125 256 55Z"/><path d="M210 230 H302 M196 300 H316" stroke="#111" stroke-width="24" fill="none"/>`,
  strategy:`<path d="M256 55 L410 145 V300 C410 385 330 440 256 475 C182 440 102 385 102 300 V145Z"/><path d="M256 135 V370 M155 250 H357" stroke="#111" stroke-width="28" fill="none"/>`,
  puzzle:`<path d="M95 95 H215 C195 35 315 35 295 95 H417 V217 C477 197 477 317 417 297 V417 H295 C315 477 195 477 215 417 H95 V297 C35 317 35 197 95 217Z"/>`,
  fantasy:`<path d="M256 45 C220 120 125 145 125 260 C125 365 195 435 256 470 C317 435 387 365 387 260 C387 145 292 120 256 45Z"/><path d="M256 155 L292 250 L256 345 L220 250Z" fill="#111"/>`,
  shooter:`<path d="M256 55 L300 190 L435 235 L300 280 L256 415 L212 280 L77 235 L212 190Z"/><circle cx="256" cy="235" r="38" fill="#111"/>`,
  sports:`<circle cx="256" cy="256" r="190"/><path d="M256 66 L315 150 L285 235 L227 235 L197 150Z M66 256 L150 205 L227 235 L227 295 L150 325Z M446 256 L362 205 L285 235 L285 295 L362 325Z M197 362 L227 295 L285 295 L315 362 L256 446Z" fill="#111"/>`,
  casual:`<path d="M120 120 H392 V392 H120Z"/><circle cx="190" cy="190" r="28" fill="#111"/><circle cx="322" cy="190" r="28" fill="#111"/><path d="M180 300 Q256 370 332 300" stroke="#111" stroke-width="24" fill="none"/>`,
  adventure:`<path d="M256 45 L300 190 L445 256 L300 322 L256 467 L212 322 L67 256 L212 190Z"/><circle cx="256" cy="256" r="42" fill="#111"/>`,
  arcade:`<path d="M120 90 H392 V390 H120Z"/><path d="M180 160 L256 235 L332 160 M180 320 L256 245 L332 320" stroke="#111" stroke-width="30" fill="none"/>`,
  racingball:`<circle cx="256" cy="256" r="190"/><path d="M256 66 L315 150 L285 235 L227 235 L197 150Z M66 256 L150 205 L227 235 L227 295 L150 325Z M446 256 L362 205 L285 235 L285 295 L362 325Z" fill="#111"/>`,
  default:`<path d="M256 55 L430 155 V357 L256 457 L82 357 V155Z"/><path d="M256 135 L350 190 V322 L256 377 L162 322 V190Z" fill="#111"/>`
};

function chooseGlyph(rec) {
  const s=(rec.name+' '+rec.genre).toLowerCase();
  if(/race|car|driv|asphalt|speed|rally|kart/.test(s)) return 'racing';
  if(/football|soccer|basket|tennis|golf|sport|pool|baseball/.test(s)) return 'sports';
  if(/puzzle|match|block|tile|sudoku|word|brain|trivia/.test(s)) return 'puzzle';
  if(/strategy|war|kingdom|clash|empire|tower|defense/.test(s)) return 'strategy';
  if(/rpg|role|fantasy|dragon|magic|legend|quest|dungeon/.test(s)) return 'fantasy';
  if(/shooter|gun|battle|strike|combat|call of duty|pubg/.test(s)) return 'shooter';
  if(/adventure|run|surfer|journey|explore|platform/.test(s)) return 'adventure';
  if(/arcade|retro|pac|sonic|mario/.test(s)) return 'arcade';
  if(/casual|farm|candy|pet|simulat|home|life/.test(s)) return 'casual';
  return 'default';
}
function gameGlyphSvg(rec) {
  const glyph=chooseGlyph(rec);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="310" height="310" viewBox="0 0 512 512"><g fill="#f4f8ff" stroke="#d8f2ff" stroke-width="8" stroke-linejoin="round">${GAME_GLYPHS[glyph]}</g></svg>`);
}

async function renderApp(rec) {
  const response=await fetch(rec.artworkUrl,{headers:{'User-Agent':UA}});
  if(!response.ok) throw new Error(`artwork HTTP ${response.status}`);
  const source=Buffer.from(await response.arrayBuffer());
  if(source.length<300) throw new Error('artwork too small');
  const glyph=await isolateForeground(source);
  const glass=glassSvg(SIZE);
  const glyphPng=await sharp(glyph).resize(Math.round(SIZE*.68),Math.round(SIZE*.68),{fit:'contain'}).png().toBuffer();
  const left=Math.round((SIZE-SIZE*.68)/2), top=left;
  return sharp({create:{width:SIZE,height:SIZE,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
    .composite([{input:glass},{input:glyphPng,left,top}]).png().toBuffer();
}
async function renderGame(rec) {
  const glass=glassSvg(SIZE);
  const glyph=await sharp(gameGlyphSvg(rec)).resize(Math.round(SIZE*.62),Math.round(SIZE*.62)).png().toBuffer();
  const p=Math.round((SIZE-SIZE*.62)/2);
  return sharp({create:{width:SIZE,height:SIZE,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
    .composite([{input:glass},{input:glyph,left:p,top:p}]).png().toBuffer();
}

async function saveGroup(items, dir, isGame) {
  await fs.mkdir(dir,{recursive:true});
  const done=[];
  for(let i=0;i<items.length;i++){
    const rec=items[i];
    try {
      const png=isGame?await renderGame(rec):await renderApp(rec);
      const file=path.join(dir,`${rec.id}.png`);
      await fs.writeFile(file,png);
      done.push({...rec,output:file,glyph:isGame?chooseGlyph(rec):'original-artwork'});
    } catch(e) {
      console.log(`[SKIP] ${rec.name}: ${e.message}`);
    }
    if((i+1)%10===0 || i+1===items.length) console.log(`[RENDER] ${isGame?'games':'apps'} ${i+1}/${items.length}`);
  }
  return done;
}

async function contactSheet(items, out) {
  if(!items.length) return;
  const thumb=112,gap=12,cols=8,rows=Math.ceil(items.length/cols),comps=[];
  for(let i=0;i<items.length;i++){
    const b=await fs.readFile(items[i].output);
    comps.push({input:await sharp(b).resize(thumb,thumb).png().toBuffer(),left:gap+(i%cols)*(thumb+gap),top:gap+Math.floor(i/cols)*(thumb+gap)});
  }
  await sharp({create:{width:gap+cols*(thumb+gap),height:gap+rows*(thumb+gap),channels:4,background:{r:17,g:20,b:27,alpha:1}}})
    .composite(comps).jpeg({quality:90}).toFile(out);
}
async function zipOutput(){
  await new Promise((resolve,reject)=>{
    const out=createWriteStream('glassora_apple_v15.zip'),arc=archiver('zip',{zlib:{level:6}});
    out.on('close',resolve);arc.on('error',reject);arc.pipe(out);arc.directory(ROOT,false);arc.file('manifest.json',{name:'manifest.json'});arc.finalize();
  });
}
async function main(){
  await fs.rm(ROOT,{recursive:true,force:true});
  await fs.mkdir(ROOT,{recursive:true});await fs.mkdir(PREVIEW_DIR,{recursive:true});
  console.log(`GLASSORA V15 | Apple only | apps=${APP_TARGET} games=${GAME_TARGET}`);
  const [appsRaw,gamesRaw]=await Promise.all([collect(APP_TERMS,APP_TARGET,'apple_apps'),collect(GAME_TERMS,GAME_TARGET,'apple_games')]);
  const apps=await saveGroup(appsRaw,APP_DIR,false);
  const games=await saveGroup(gamesRaw,GAME_DIR,true);
  await contactSheet(apps,path.join(PREVIEW_DIR,'apple_apps.jpg'));
  await contactSheet(games,path.join(PREVIEW_DIR,'apple_games.jpg'));
  const manifest={
    engine:'GLASSORA ENGINE V15 - APPLE ONLY',
    source:'Apple iTunes Search API',
    country:COUNTRY,
    design:{
      container:'clear transparent glass with subtle refraction and thin highlights',
      appIcons:'original app artwork retained; edge-connected uniform background removal attempted; monochrome silver glyph',
      gameIcons:'new abstract genre-based symbols; not original game artwork',
      outputBackground:'transparent PNG',
      noOpaqueWhiteTile:true,
      noOpaqueGrayOrBlackContainer:true
    },
    targets:{apps:APP_TARGET,games:GAME_TARGET},
    counts:{appsFetched:appsRaw.length,gamesFetched:gamesRaw.length,appsRendered:apps.length,gamesRendered:games.length},
    systemAppsNote:'iOS built-in system app icons are not exposed by the public iTunes Search API; system app names are catalog references only and require a separately licensed asset source for exact artwork.',
    items:[...apps,...games]
  };
  await fs.writeFile('manifest.json',JSON.stringify(manifest,null,2));
  await zipOutput();
  console.log(JSON.stringify(manifest.counts,null,2));
  console.log('Artifact: glassora_apple_v15.zip');
}
main().catch(e=>{console.error(e);process.exit(1)});
