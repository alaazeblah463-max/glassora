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
    # Dark, translucent smoked-glass tile. Pixels outside the squircle stay transparent.
    canvas = Image.new('RGBA', (size, size), (18, 19, 22, 0))
    body = Image.new('RGBA', (size, size), (26, 27, 31, 0))
    body.putalpha(Image.new('L', (size, size), 92))
    mask = squircle_mask(size)
    body.putalpha(ImageChops.multiply(body.getchannel('A'), mask))
    canvas = Image.alpha_composite(canvas, body)

    # Subtle top reflection and inner glass edge; no horizontal split or opaque panel.
    shine = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shine)
    sd.rounded_rectangle([3, 3, size-4, size-4], radius=int(size*.225),
                         outline=(235, 239, 246, 105), width=max(2, size//90))
    sd.arc([size*.10, size*.08, size*.90, size*.88], 195, 345,
           fill=(255, 255, 255, 34), width=max(2, size//65))
    shine.putalpha(ImageChops.multiply(shine.getchannel('A'), mask))
    canvas = Image.alpha_composite(canvas, shine)
    inner = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(inner).rounded_rectangle(
        [size*.035, size*.035, size*.965, size*.965],
        radius=int(size*.205), outline=(255,255,255,24), width=max(1,size//150))
    inner.putalpha(ImageChops.multiply(inner.getchannel('A'), mask))
    canvas = Image.alpha_composite(canvas, inner)
    return canvas, mask


def extract_glyph(icon_img, target):
    # Preserve the actual app mark: remove a mostly uniform edge/background,
    # then render the remaining logo as a clean silver-white glyph.
    img = icon_img.convert('RGBA')
    side = min(img.size)
    img = img.crop(((img.width-side)//2, (img.height-side)//2,
                    (img.width-side)//2+side, (img.height-side)//2+side))
    img = img.resize((192, 192), LANCZOS)
    arr = np.asarray(img, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.int16)
    alpha = arr[:, :, 3].astype(np.uint8)

    if np.any(alpha < 250):
        foreground = alpha.astype(np.float32) / 255.0
    else:
        # Estimate the icon background from its outer border.
        border = np.concatenate((rgb[0,:,:], rgb[-1,:,:], rgb[:,0,:], rgb[:,-1,:]), axis=0)
        bg = np.median(border, axis=0)
        distance = np.sqrt(np.sum((rgb - bg) ** 2, axis=2))
        foreground = np.clip((distance - 20.0) / 38.0, 0.0, 1.0)

        # Keep a little more fine detail in the original mark.
        foreground = np.asarray(
            Image.fromarray((foreground * 255).astype(np.uint8), 'L')
                 .filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(0.35)),
            dtype=np.float32) / 255.0

    # Avoid accidentally turning a full-bleed background into the logo.
    if float((foreground > .35).mean()) > .78 or float((foreground > .35).mean()) < .012:
        gray = np.asarray(img.convert('L'), dtype=np.float32) / 255.0
        foreground = np.clip((gray - .10) / .72, 0.0, 1.0)

    # Silver-white logo with subtle tonal depth, retaining the extracted silhouette.
    h, w = foreground.shape
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    tone = 0.98 - 0.12 * yy
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip(248 * tone, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(249 * tone, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(255 * tone, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(foreground * 255, 0, 255).astype(np.uint8)
    glyph = Image.fromarray(out, 'RGBA')
    bbox = glyph.getbbox()
    if bbox:
        glyph = glyph.crop(bbox)
    # Fit mark inside a generous clear margin, keeping its original proportions.
    box = max(1, int(target * .76))
    glyph.thumbnail((box, box), LANCZOS)
    result = Image.new('RGBA', (target, target), (0,0,0,0))
    result.alpha_composite(glyph, ((target-glyph.width)//2, (target-glyph.height)//2))
    return result


def render_glassora(icon_bytes, size=256):
    icon = Image.open(BytesIO(icon_bytes))
    glass, mask = build_glass(size)
    gsize = int(size * .72)
    glyph = extract_glyph(icon, gsize)
    gx, gy = (size - gsize)//2, (size - gsize)//2

    # Soft contact shadow gives the logo slight depth without a hard badge.
    shadow = Image.new('RGBA', (size, size), (0,0,0,0))
    sh = Image.new('RGBA', glyph.size, (0,0,0,115))
    sh.putalpha(glyph.getchannel('A').point(lambda value: int(value * 0.45)))
    shadow.alpha_composite(sh, (gx, gy))
    shadow = shadow.filter(ImageFilter.GaussianBlur(max(1, size//90)))
    result = Image.alpha_composite(glass, shadow)

    logo_layer = Image.new('RGBA', (size, size), (0,0,0,0))
    logo_layer.alpha_composite(glyph, (gx, gy))
    result = Image.alpha_composite(result, logo_layer)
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
