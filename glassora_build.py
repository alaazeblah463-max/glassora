import os, sys, json, time, requests, zipfile
from pathlib import Path
from io import BytesIO
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np

TARGET = int(os.environ.get('TARGET', '30000'))
SIZE = 256
WEBP_Q = 78
OUT = Path('output'); OUT.mkdir(exist_ok=True)

LANCZOS = getattr(Image, 'LANCZOS', None) or getattr(Image.Resampling, 'LANCZOS', Image.BICUBIC)

TERMS = ['app','game','music','photo','video','chat','social','bank','shop','news',
         'weather','map','travel','fitness','health','food','sport','education',
         'book','movie','tv','radio','tool','utility','productivity','business',
         'finance','crypto','dating','messenger','camera','editor','pdf','note',
         'calendar','task','reminder','alarm','clock','browser','vpn','security',
         'antivirus','cleaner','launcher','keyboard','widget','theme','wallpaper',
         'sound','stream','podcast','audiobook','ebook','translator','dictionary',
         'learning','language','math','kids','puzzle','action','racing','card game',
         'board game','strategy','rpg','mmo','casual','arcade','shooter','adventure',
         'simulation','trivia','chess','car','football','basketball','piano','guitar',
         'cooking','recipe','diet','sleep','meditation','yoga','run','walk','bike']

COUNTRIES = ['us','gb','ca','au','de','fr','it','es','nl','be','ch','at','se','no',
             'dk','fi','pl','ru','tr','ua','in','id','th','vn','my','ph','sg','jp',
             'kr','cn','hk','tw','br','mx','ar','cl','co','pe','eg','sa','ae','il',
             'za','ng','ke','ma','ro','cz','gr','pt']

def squircle_mask(size):
    img = Image.new('L', (size, size), 0)
    ImageDraw.Draw(img).rounded_rectangle([0,0,size-1,size-1], radius=int(size*0.225), fill=255)
    return img

def vgrad(size, stops):
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    for y in range(size):
        pos = y / max(1, size - 1)
        for i in range(len(stops) - 1):
            p1, c1 = stops[i]; p2, c2 = stops[i+1]
            if p1 <= pos <= p2:
                t = (pos - p1) / max(1e-6, p2 - p1)
                for k in range(4):
                    arr[y, :, k] = int(c1[k] + (c2[k] - c1[k]) * t)
                break
    return Image.fromarray(arr, mode='RGBA')

def build_glass(size):
    body = vgrad(size, [(0.00,(235,233,244,56)),(0.25,(205,202,216,36)),
                        (0.55,(175,172,188,23)),(0.82,(155,152,168,28)),
                        (1.00,(225,223,236,46))])
    mist = vgrad(size, [(0.00,(255,255,255,41)),(0.36,(255,255,255,10)),(1.00,(255,255,255,0))])
    ma = np.array(mist); ma[int(size*0.40):, :, 3] = 0
    mist = Image.fromarray(ma, mode='RGBA')
    shade = vgrad(size, [(0.00,(20,16,28,0)),(0.85,(20,16,28,8)),(1.00,(255,255,255,36))])
    sa = np.array(shade); sa[:int(size*0.50), :, 3] = 0
    shade = Image.fromarray(sa, mode='RGBA')
    canvas = Image.alpha_composite(body, mist)
    canvas = Image.alpha_composite(canvas, shade)
    n = Image.effect_noise((size, size), sigma=22).convert('L')
    na = (np.array(n, dtype=np.float32) * 0.06).astype(np.uint8)
    noise = np.zeros((size, size, 4), dtype=np.uint8)
    noise[:, :, 0] = noise[:, :, 1] = noise[:, :, 2] = 255
    noise[:, :, 3] = na
    canvas = Image.alpha_composite(canvas, Image.fromarray(noise, mode='RGBA'))
    r = int(size * 0.225)
    lay = Image.new('RGBA', (size, size), (0,0,0,0))
    ImageDraw.Draw(lay).rounded_rectangle([14,14,size-15,size-15],
        radius=r-7, outline=(0,0,0,28), width=max(4, size//50))
    canvas = Image.alpha_composite(canvas, lay)
    lay = Image.new('RGBA', (size, size), (0,0,0,0))
    ImageDraw.Draw(lay).rounded_rectangle([20,20,size-21,size-21],
        radius=r-14, outline=(255,255,255,50), width=max(2, size//90))
    canvas = Image.alpha_composite(canvas, lay)
    lay = Image.new('RGBA', (size, size), (0,0,0,0))
    ImageDraw.Draw(lay).rounded_rectangle([2,2,size-3,size-3],
        radius=r-2, outline=(255,255,255,110), width=max(2, size//80))
    canvas = Image.alpha_composite(canvas, lay)
    m = squircle_mask(size)
    canvas.putalpha(ImageChops.multiply(canvas.getchannel('A'), m))
    return canvas, m

def extract_glyph(icon_img, target):
    img = icon_img.convert('RGBA')
    side = min(img.size)
    img = img.crop(((img.width-side)//2, (img.height-side)//2,
                    (img.width-side)//2+side, (img.height-side)//2+side)).resize((512,512), LANCZOS)
    arr = np.array(img, dtype=np.float32)
    corners = np.concatenate([arr[:15,:15].reshape(-1,4), arr[:15,-15:].reshape(-1,4),
                              arr[-15:,:15].reshape(-1,4), arr[-15:,-15:].reshape(-1,4)])
    bg = np.median(corners[:,:3], axis=0)
    diff = np.sqrt(np.sum((arr[:,:,:3]-bg)**2, axis=2))
    mask = diff > 45
    m_img = Image.fromarray((mask.astype(np.uint8)*255), mode='L')
    m_img = m_img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    mask = np.array(m_img) > 128
    ratio = mask.sum() / mask.size
    out = np.zeros((512, 512, 4), dtype=np.uint8)
    if ratio < 0.03 or ratio > 0.70:
        gray = np.array(img.convert('L'), dtype=np.uint8)
        out[:,:,0] = 240; out[:,:,1] = 240; out[:,:,2] = 245
        out[:,:,3] = gray
    else:
        for y in range(512):
            t = y / 511.0
            r = int(255 - t*40); g = int(255 - t*40); b = int(255 - t*35)
            out[y, mask[y]] = [r, g, b, 255]
    return Image.fromarray(out, mode='RGBA').resize((target, target), LANCZOS)

def render_glassora(icon_bytes, size=256):
    icon = Image.open(BytesIO(icon_bytes))
    glass, mask = build_glass(size)
    gsize = int(size * 0.54)
    glyph = extract_glyph(icon, gsize)
    gx, gy = (size - gsize)//2, (size - gsize)//2
    shadow = Image.new('RGBA', (size, size), (0,0,0,0))
    sh = Image.new('RGBA', (gsize, gsize), (0,0,0,95))
    shadow.paste(sh, (gx, gy+3), glyph.getchannel('A'))
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    result = Image.alpha_composite(glass, shadow)
    gl = Image.new('RGBA', (size, size), (0,0,0,0))
    gl.paste(glyph, (gx, gy), glyph)
    result = Image.alpha_composite(result, gl)
    result.putalpha(ImageChops.multiply(result.getchannel('A'), mask))
    return result

def fetch_ios_apps(target):
    seen = set(); apps = []
    for country in COUNTRIES:
        if len(apps) >= target: break
        for term in TERMS:
            if len(apps) >= target: break
            try:
                r = requests.get('https://itunes.apple.com/search',
                    params={'term': term, 'country': country, 'entity': 'software', 'limit': 200},
                    timeout=20)
                if r.status_code == 429:
                    print('Rate limit, waiting 60s...'); time.sleep(60); continue
                if not r.ok: continue
                for a in r.json().get('results', []):
                    tid = a.get('trackId')
                    if not tid or tid in seen: continue
                    icon = a.get('artworkUrl512') or a.get('artworkUrl100')
                    if not icon: continue
                    seen.add(tid)
                    apps.append({'id': str(tid), 'name': a.get('trackName',''), 'iconUrl': icon})
                    if len(apps) >= target: break
            except Exception as e:
                print(f'err: {e}')
            time.sleep(3.2)
            if len(apps) % 500 == 0 and len(apps) > 0:
                print(f'Fetched {len(apps)} apps...')
    print(f'Total fetched: {len(apps)}')
    return apps

def process_one(app):
    safe = ''.join(c if c.isalnum() or c in '._-' else '_' for c in app['id'])
    out_path = OUT / f'{safe}.webp'
    if out_path.exists(): return 'skip'
    try:
        r = requests.get(app['iconUrl'], timeout=15,
                        headers={'User-Agent': 'Mozilla/5.0'})
        if not r.ok or len(r.content) < 500: return 'fail'
        img = render_glassora(r.content, SIZE)
        img.save(out_path, 'WEBP', quality=WEBP_Q, method=4)
        return 'done'
    except Exception as e:
        return f'fail:{e}'

def main():
    print(f'🎯 Target: {TARGET}')
    print('📥 Fetching iOS apps...')
    apps = fetch_ios_apps(TARGET)
    Path('apps.json').write_text(json.dumps(apps, ensure_ascii=False))
    print(f'✅ {len(apps)} apps fetched')
    print('🎨 Rendering icons (parallel)...')
    done = fail = skip = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futures = [ex.submit(process_one, a) for a in apps]
        for i, f in enumerate(futures):
            r = f.result()
            if r == 'done': done += 1
            elif r == 'skip': skip += 1
            else: fail += 1
            if (i+1) % 200 == 0:
                print(f'Progress: {i+1}/{len(apps)} | done={done} fail={fail}')
    print(f'✅ Rendered: done={done} skip={skip} fail={fail}')
    print('📦 Zipping...')
    with zipfile.ZipFile('glassora_60000.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in sorted(OUT.glob('*.webp')):
            z.write(f, f.name)
        if Path('apps.json').exists():
            z.write('apps.json', 'apps.json')
    size_mb = Path('glassora_60000.zip').stat().st_size / 1024 / 1024
    print(f'✅ ZIP ready: {size_mb:.1f} MB')

if __name__ == '__main__':
    main()
