// Store catalog collection for GLASSORA.
// Google Play uses the community google-play-scraper package (unofficial).
// Apple uses Apple's public iTunes Search API.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const APP_TERMS = [
  'social media','messaging','photo editor','video editor','music streaming',
  'web browser','navigation maps','finance banking','shopping','productivity',
  'weather','fitness','education','news','cloud storage','email','travel',
  'food delivery','design','AI assistant'
];
const GAME_TERMS = [
  'action games','puzzle games','racing games','strategy games','simulation games',
  'role playing games','sports games','arcade games','adventure games','casual games',
  'multiplayer games','shooting games','board games','card games','platform games'
];

function catalogNameKey(value) {
  let key = String(value || '').toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/®|™|©/g, '')
    .replace(/[^a-z0-9]+/g, '');
  const aliases = {
    telegrammessenger:'telegram',
    discordtalkplayhangout:'discord',
    tiktokvideosshoplive:'tiktok',
    spotifymusicandpodcasts:'spotify',
    twitter:'x'
  };
  return aliases[key] || key;
}

function uniqueByName(items, limit = 50) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = catalogNameKey(item.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

function uniqueById(items, idOf, limit = 50) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const id = String(idOf(item) || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

async function collectGooglePlay(kind, limit) {
  const mod = await import('google-play-scraper');
  const gplay = mod.default || mod;
  const category = kind === 'games' ? gplay.category.GAME : gplay.category.APPLICATION;
  const terms = kind === 'games' ? GAME_TERMS : APP_TERMS;
  const gathered = [];
  for (const term of terms) {
    try {
      const rows = await gplay.search({ term, num: 50, category, country: 'us', lang: 'en' });
      for (const row of rows || []) {
        if (row.appId && row.title && row.icon) {
          gathered.push({
            platform: 'android', kind, id: row.appId, name: row.title,
            imageUrl: row.icon, storeUrl: row.url || `https://play.google.com/store/apps/details?id=${encodeURIComponent(row.appId)}`,
            source: 'google-play'
          });
        }
      }
    } catch (error) {
      console.warn(`[google-play] ${kind} search "${term}" failed: ${error.message}`);
    }
    if (uniqueByName(gathered, limit).length >= limit) break;
    await sleep(180);
  }
  return uniqueByName(uniqueById(gathered, x => x.id, gathered.length), limit);
}

async function collectApple(kind, limit) {
  const terms = kind === 'games' ? GAME_TERMS : APP_TERMS;
  const gathered = [];
  for (const term of terms) {
    try {
      const url = new URL('https://itunes.apple.com/search');
      url.search = new URLSearchParams({
        term, entity: 'software', country: 'us', limit: '200'
      }).toString();
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      for (const row of data.results || []) {
        const isGame = (row.genreIds || []).includes('6014') ||
          String(row.primaryGenreName || '').toLowerCase() === 'games';
        if ((kind === 'games') !== isGame) continue;
        const id = row.trackId;
        const imageUrl = row.artworkUrl512 || row.artworkUrl100;
        if (!id || !row.trackName || !imageUrl) continue;
        gathered.push({
          platform: 'ios', kind, id: String(id), name: row.trackName,
          imageUrl, storeUrl: row.trackViewUrl || '',
          source: 'apple-itunes-search'
        });
      }
    } catch (error) {
      console.warn(`[apple] ${kind} search "${term}" failed: ${error.message}`);
    }
    if (uniqueById(gathered, x => x.id, limit).length >= limit) break;
    await sleep(250);
  }
  return uniqueById(gathered, x => x.id, limit);
}

export async function collectStoreCatalog() {
  const jobs = [
    ['android', 'apps'], ['android', 'games'],
    ['ios', 'apps'], ['ios', 'games']
  ];
  const batches = await Promise.all(jobs.map(async ([platform, kind]) => {
    console.log(`\\n📥 Collecting ${platform} ${kind}...`);
    try {
      const rows = platform === 'android'
        ? await collectGooglePlay(kind, 240)
        : await collectApple(kind, 240);
      console.log(`[catalog] ${platform}/${kind}: ${rows.length} candidates`);
      return rows;
    } catch (error) {
      console.error(`[catalog] ${platform}/${kind}: ${error.message}`);
      return [];
    }
  }));
  return batches.flat();
}
