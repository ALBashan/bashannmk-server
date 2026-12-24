"""Builds seed/catalog.json and public/parts/*.webp from Bashan's published price list (xlsx) and parts catalogue (pdf).
Usage: python3 tools/build_catalog.py prices.xlsx catalogue.pdf     (needs poppler-utils, openpyxl, Pillow)

A price-list number is a catalogue number plus a 2-3 digit supplier suffix, so 700422005 is catalogue part 7004220.
"""
import collections, html, io, json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import openpyxl
from PIL import Image, ImageStat

XLSX, PDF = sys.argv[1:3]
ROOT = Path(__file__).resolve().parent.parent
SECTIONS = [(3, 44, 'compressor'), (46, 74, 'evaporator'), (76, 84, 'blower'), (86, 108, 'condenser'), (110, 130, 'fan'), (132, 133, 'drier'),
            (135, 137, 'clutch'), (139, 148, 'heater'), (149, 150, 'transport'), (151, 153, 'misc'), (154, 158, 'valve')]
KIND = dict(compressor='מדחס', evaporator='מאייד', blower='מפוח', condenser='מעבה', fan='מאוורר', drier='מייבש', clutch='', heater='רדיאטור חימום', transport='', misc='', valve='בוכנת ספיקה')
BIDI = re.compile('[\u200e\u200f\u202a-\u202e\u2066-\u2069]')

def clean(s):
    s = BIDI.sub(' ', s).replace('\xad', '-').replace('’', "'").replace('‘', "'").replace('”', '"').replace('“', '"')
    s = re.sub(r'ב\s*\.\s*א?מ\s*\.\s*וו', 'ב.מ.וו', s); s = re.sub(r"ג'י\s*\.\s*אמ\s*\.\s*סי", "ג'י.אמ.סי", s)
    s = re.sub(r'(?<![א-ת])מ\s*-?\s*(\d{2,4})\s*-(?!\d)', r' מ-\1 ', s)
    s = re.sub(r'(?<![א-ת])מ\s*-\s*(\d{2}|\d{4})(?![\d.])', r'מ-\1', s); s = re.sub(r'(?<=[^\s(])\(', ' (', s); s = re.sub(r'\)(?=[^\s,.)])', ') ', s)
    s = re.sub(r'\s+([,.:)])', r'\1', s); s = re.sub(r'\(\s+', '(', s)
    return ' '.join(s.split()).strip(' -:,')

def run(*a): return subprocess.run(a, capture_output=True).stdout
def section(p): return next((c for a, b, c in SECTIONS if a <= p <= b), None)

def table(p, cat):
    for l in run('pdftotext', '-layout', '-f', str(p), '-l', str(p), PDF, '-').decode().split('\n'):
        l = ' '.join(BIDI.sub(' ', l).split())
        m = re.match(r'^(\d{6,})\s*(\D.*)$', l) or re.match(r'^(.*\S)\s+(\d{7,})$', l)
        if not m: continue
        sku, name = (m[1], m[2]) if m[1].isdigit() else (m[2], m[1])
        yield dict(sku=sku, name=clean(name), cat=cat, page=p)

# -bbox-layout gives glyphs in visual order: Hebrew words arrive reversed and lines run left to right.
def logical(words):
    out, ltr = [], []
    neutral = lambda w: not re.search('[A-Za-z0-9]', w)
    def flush():
        a, b = 0, len(ltr)
        while a < b and neutral(ltr[a]): a += 1
        while b > a and neutral(ltr[b - 1]): b -= 1
        out.extend(ltr[:a] + ltr[a:b][::-1] + ltr[b:]); ltr.clear()
    for w in reversed(words):
        w = BIDI.sub('', w)
        if re.search('[א-ת]', w):
            flush()
            w = w[::-1]
            out.append(re.sub(r'[A-Za-z0-9][A-Za-z0-9./]*', lambda m: ' ' + m[0][::-1] + ' ' if len(m[0]) > 1 else m[0], w))
        else: ltr.append(w)
    flush(); return ' '.join(out)

def grid(p, cat):
    cols = 2 if p in (149, 150) else 3
    x = run('pdftotext', '-bbox-layout', '-f', str(p), '-l', str(p), PDF, '-').decode()
    lines = []
    for m in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', x, re.S):
        x0, y0, x1, y1 = map(float, m.groups()[:4])
        text = clean(logical([html.unescape(w) for _, w in sorted((float(x), w) for x, w in re.findall(r'<word xMin="([\d.]+)"[^>]*>(.*?)</word>', m[5]))]))
        if 100 < y0 < 742 and text and 'להמחשה' not in text: lines.append(((x0 + x1) / 2, y0, y1, text))
    for k in range(cols):
        name, top = [], None
        for cx, y0, y1, text in sorted((l for l in lines if int(l[0] / (595.3 / cols)) == k), key=lambda l: l[1]):
            if top is None: top = y0
            m = re.search(r'(?<!\d)(\d{6,})(?!\d)', text)
            rest = clean(re.sub(r'מק\s*"\s*ט\s*:?', '', text.replace(m[1], '') if m else text))
            if rest: name.append(rest)
            if m:
                yield dict(sku=m[1], name=clean(' '.join(name)), cat=cat, page=p, box=(cx, top)); name, top = [], None

def photos(p, parts):
    im = Image.open(io.BytesIO(run('pdftoppm', '-r', '130', '-f', str(p), '-l', str(p), '-png', PDF))).convert('RGB'); z = 130 / 72; out = {}
    for r in parts:
        cx, top = r['box']
        c = im.crop(tuple(int(v * z) for v in (cx - 96, top - 112, cx + 96, top)))
        # The frame is a dark rectangle; keep what is inside it.
        g = c.convert('L'); w, h = g.size; px = g.load()
        ys = [y for y in range(h) if sum(px[i, y] < 110 for i in range(w)) > 120 * z]; xs = [i for i in range(w) if sum(px[i, y] < 110 for y in range(h)) > 70 * z]
        if len(ys) < 2 or len(xs) < 2 or ys[-1] - ys[0] < 60 * z or xs[-1] - xs[0] < 120 * z: continue
        c = c.crop((xs[0] + 4, ys[0] + 4, xs[-1] - 3, ys[-1] - 3))
        if ImageStat.Stat(c.convert('L')).stddev[0] < 8: continue
        out[r['sku']] = c
    return out

MAKES = {k: v for v, ks in {
    'טויוטה': 'טויוטה', 'לקסוס': 'לקסוס', 'יונדאי': 'יונדאי', 'קיה': 'קיה,קאיה', 'מאזדה': 'מאזדה,מזדה', 'פולקסווגן': 'פולקסווגן,פולקסוואגן,פולקסואגן', 'סקודה': 'סקודה', 'סיאט': 'סיאט',
    'אאודי': 'אאודי,אודי', 'רנו': 'רנו', "דאצ'יה": "דאצ'יה,דציה", "פיג'ו": "פיג'ו", 'סיטרואן': 'סיטרואן', 'פורד': 'פורד', 'שברולט': 'שברולט', 'ביואיק': 'ביואיק', 'קאדילק': 'קאדילק', 'אופל': 'אופל',
    'ניסאן': 'ניסאן', 'אינפיניטי': 'אינפיניטי', 'מיצובישי': 'מיצובישי', 'סוזוקי': 'סוזוקי', 'סובארו': 'סובארו', 'הונדה': 'הונדה', 'מרצדס': 'מרצדס,מרסדס', 'ב.מ.וו': 'ב.מ.וו', 'מיני': 'מיני', 'וולוו': 'וולוו,וולו',
    'פיאט': 'פיאט', 'אלפא רומיאו': 'אלפא', 'איסוזו': 'איסוזו', "ג'יפ": "ג'יפ", 'קרייזלר': 'קרייזלר', "דודג'": "דודג'", 'דייהטסו': 'דייהטסו', 'סאנגיונג': 'סאנגיונג', 'לנדרובר': 'לנדרובר,לאנדרובר',
    'דאף': 'דאף', 'סקניה': 'סקניה', 'מאן': 'מאן', 'איווקו': 'איווקו'}.items() for k in ks.split(',')}
MODELS = {}
for line in """טויוטה: קורולה=COROLLA יאריס=YARIS קאמרי=CAMRY קמרי=CAMRY היילקס=HILUX ויגו=HILUX לאנדקרוזר=LAND_CRUISER לנדקרוזר=LAND_CRUISER פריוס=PRIUS ורסו=VERSO אוונסיס=AVENSIS אוריס=AURIS סיינה=SIENNA AYGO=AYGO אייגו=AYGO CHR=CHR
יונדאי: אקסנט=ACCENT סונטה=SONATA טוסון=TUCSON סנטה=SANTA_FE גטס=GETZ אלנטרה=ELANTRA טראקאן=TERRACAN איוניק=IONIQ קונה=KONA I10=I10 I-10=I10 I20=I20 I-20=I20 I25=I25 I-25=I25 I30=I30 I-30=I30 I35=I35 I-35=I35 I40=I40 I-40=I40 IX35=IX35 I800=I800
קיה: פיקנטו=PICANTO ריו=RIO סיד=CEED פורטה=FORTE ספורטאג'=SPORTAGE ספורטג'=SPORTAGE סורנטו=SORENTO קרניבל=CARNIVAL קארנס=CARENS אופטימה=OPTIMA מג'נטיס=MAGENTIS סראטו=CERATO סול=SOUL נירו=NIRO סטוניק=STONIC
סקודה: אוקטביה=OCTAVIA פביה=FABIA סופרב=SUPERB ראפיד=RAPID סיטיגו=CITIGO יטי=YETI רומסטר=ROOMSTER קודיאק=KODIAQ
פולקסווגן: גולף=GOLF פולו=POLO פאסאט=PASSAT ג'טה=JETTA טוארג=TOUAREG טיגואן=TIGUAN קראפטר=CRAFTER קאדי=CADDY טורן=TOURAN טרנספורטר=TRANSPORTER T5=TRANSPORTER אמרוק=AMAROK
סיאט: איביזה=IBIZA לאון=LEON אלטאה=ALTEA אטקה=ATECA
אאודי: A1=A1 A3=A3 A4=A4 A-4=A4 A5=A5 A6=A6 A-6=A6 A7=A7 A8=A8 A-8=A8 Q3=Q3 Q-3=Q3 Q5=Q5 Q7=Q7 TT=TT
רנו: קליאו=CLIO מגאן=MEGANE קנגו=KANGOO פלואנס=FLUENCE סניק=SCENIC קפצ'ור=CAPTUR לגונה=LAGUNA טראפיק=TRAFIC מאסטר=MASTER קולאוס=KOLEOS סימבול=SYMBOL קדג'אר=KADJAR
דאצ'יה: דאסטר=DUSTER לוגאן=LOGAN סנדרו=SANDERO דוקר=DOKKER לודג'י=LODGY
פיג'ו: 107=107 108=108 2008=2008 206=206 207=207 208=208 301=301 3008=3008 306=306 307=307 308=308 406=406 407=407 5008=5008 508=508 607=607 פרטנר=PARTNER אקספרט=EXPERT בוקסר=BOXER
סיטרואן: C1=C1 C2=C2 C3=C3 C4=C4 C5=C5 C8=C8 ברלינגו=BERLINGO ג'מפי=JUMPY ג'מפר=JUMPER קסרה=XSARA
פורד: פוקוס=FOCUS פיאסטה=FIESTA מונדאו=MONDEO טרנזיט=TRANSIT קונקט=CONNECT אקספלורר=EXPLORER אדג'=EDGE קוגה=KUGA פיוז'ן=FUSION אסקייפ=ESCAPE אקו=ECOSPORT ריינג'ר=RANGER
שברולט: קרוז=CRUZE מאליבו=MALIBU ספארק=SPARK אפיקה=EPICA אוואו=AVEO סוניק=SONIC קפטיבה=CAPTIVA טרוורס=TRAVERSE סילברדו=SILVERADO סוואנה=SAVANA טראקס=TRAX אופטרה=OPTRA אימפלה=IMPALA אורלנדו=ORLANDO אקווינוקס=EQUINOX
אופל: אסטרה=ASTRA קורסה=CORSA אינסיגניה=INSIGNIA זפירה=ZAFIRA מוקה=MOKKA מריבה=MERIVA וקטרה=VECTRA קומבו=COMBO
ניסאן: מיקרה=MICRA טידה=TIIDA נוט=NOTE קשקאי=QASHQAI ג'וק=JUKE סנטרה=SENTRA אלטימה=ALTIMA נבארה=NAVARA אקסטרייל=X-TRAIL מוראנו=MURANO אלמרה=ALMERA פתפיינדר=PATHFINDER פת'פיינדר=PATHFINDER
מיצובישי: לנסר=LANCER אאוטלנדר=OUTLANDER ספייס=SPACE_STAR האנטר=HUNTER אטראז'=ATTRAGE פאג'רו=PAJERO טרייטון=TRITON ASX=ASX
סוזוקי: סוויפט=SWIFT ויטארה=VITARA ויטרה=VITARA ליאנה=LIANA ספלאש=SPLASH סלריו=CELERIO באלנו=BALENO איגניס=IGNIS SX4=SX4 קרוסאובר=CROSSOVER ג'ימני=JIMNY אלטו=ALTO
סובארו: פורסטר=FORESTER אימפרזה=IMPREZA B3=B3 B4=B4 לגאסי=LEGACY אאוטבק=OUTBACK XV=XV
הונדה: סיוויק=CIVIC ג'אז=JAZZ אקורד=ACCORD CRV=CRV HRV=HRV אינסייט=INSIGHT
מאזדה: לאנטיס=LANTIS לנטיס=LANTIS 2=2 3=3 5=5 6=6 CX5=CX5 CX-5=CX5 CX7=CX7 CX9=CX9 BT50=BT50
מרצדס: ספרינטר=SPRINTER ויטו=VITO ויאנו=VIANO
ב.מ.וו: X1=X1 X3=X3 X5=X5 X6=X6
מיני: קופר=COOPER קאנטרימן=COUNTRYMAN
פיאט: פונטו=PUNTO דובלו=DOBLO דוקאטו=DUCATO 500=500 פנדה=PANDA טיפו=TIPO בראבו=BRAVO קובו=QUBO סקודו=SCUDO פיורינו=FIORINO
איסוזו: דימקס=D-MAX
ג'יפ: שירוקי=CHEROKEE קומפאס=COMPASS רנגלר=WRANGLER ליברטי=LIBERTY פטריוט=PATRIOT רנגייד=RENEGADE
דייהטסו: סיריון=SIRION טריוס=TERIOS
וולוו: S40=S40 S-40=S40 S60=S60 S80=S80 S-80=S80 V40=V40 V60=V60 XC60=XC60 XC90=XC90 C30=C30""".split('\n'):
    make, rest = line.split(': ')
    for w in rest.split():
        he, lat = w.split('='); MODELS[(make, he)] = lat.replace('_', ' ')
# A Hebrew model name identifies its make by itself; digits and Latin codes need the make beside them.
SOLO = {he: (mk, lat) for (mk, he), lat in MODELS.items() if re.search('[א-ת]', he) and he not in ('סול', 'סנטה', 'סיד', 'אקו', 'ספייס', 'נוט')}

def year(s): n = int(s); return n if n > 1900 else 1900 + n if n > 40 else 2000 + n
def fitments(name):
    lo = hi = None; spans = []
    for a, b in re.findall(r"(?<![\d./A-Z-])(\d{2}|\d{4})-(\d{2}|\d{4})(?![\d.L/])", name):
        a, b = year(a), year(b); a, b = min(a, b), max(a, b)
        if 1970 < a and b < 2030: spans.append((a, b))
    spans += [(year(a), None) for a in re.findall(r'(?<![א-ת])מ-(\d{2}|\d{4})(?!\d|\.|-\d)', name)] + [(None, year(a)) for a in re.findall(r'עד[ -]+(\d{2}|\d{4})(?![\d.])', name)]
    if spans:
        lo = None if any(a is None for a, _ in spans) else min(a for a, _ in spans); hi = None if any(b is None for _, b in spans) else max(b for _, b in spans)
    body = re.sub(r'(?<!\S)(?:מ-|עד[ -]+)?(?:\d{2}|\d{4})-(?:\d{2}|\d{4})?(?!\S)|מ-\d+|\d+(?:\.\d+)L?|\d+ (?=דלתות|ברגים|פינים|מובילים|מאווררים|עובי|נפח)', ' ', name)
    out, make = {}, None
    for w in re.split(r'[\s/,()+]+', body):
        if w in MAKES: make = MAKES[w]; out.setdefault((make, None)); continue
        hit = (make, MODELS[(make, w)]) if (make, w) in MODELS else SOLO.get(w)
        if hit: out[hit] = 1; make = hit[0]
    named = {m for m, d in out if d}
    return [dict(make=m, model=d or '', year_from=lo, year_to=hi) for m, d in out if d or m not in named]

rows = []
with ThreadPoolExecutor(6) as ex:
    for part in ex.map(lambda p: list((table if 76 <= p <= 148 else grid)(p, section(p))) if section(p) else [], range(3, 159)): rows += part
base = {}
for r in rows:
    if r['sku'] not in base or len(r['name']) > len(base[r['sku']]['name']): base[r['sku']] = r
pages = collections.defaultdict(list)
for r in base.values():
    if 'box' in r: pages[r['page']].append(r)
imgs = {}
with ThreadPoolExecutor(6) as ex:
    for d in ex.map(lambda kv: photos(*kv), pages.items()): imgs.update(d)
# Bashan's logo stands in for a missing photo: dark red strokes covering a clear share of a white picture.
def is_logo(im):
    px = im.convert('RGB').resize((100, 60)).tobytes(); rgb = list(zip(px[::3], px[1::3], px[2::3]))
    red = sum(r > 110 and g < 90 and b < 90 and r - max(g, b) > 60 for r, g, b in rgb) / len(rgb); white = sum(min(c) > 235 for c in rgb) / len(rgb)
    return red > .04 and white > .45
drop = [s for s, i in imgs.items() if is_logo(i)]; print('logo placeholders', len(drop))
for s in drop: del imgs[s]
folder = ROOT / 'public/parts'
for f in folder.glob('*.webp'): f.unlink()
for s, i in imgs.items(): i.thumbnail((300, 220)); i.save(folder / f'{s}.webp', quality=62, method=6)

prices = {}
for a, _, c in list(openpyxl.load_workbook(XLSX, data_only=True).active.iter_rows(values_only=True))[1:]:
    if a is not None: prices[str(a).strip()] = round(c * 100)
def base_of(s): return next((s[:n] for n in (len(s), len(s) - 2, len(s) - 3) if s[:n] in base), None)
seen = collections.defaultdict(collections.Counter)
for s in prices:
    b = base_of(s)
    if b: seen[(len(s), s[:2])][base[b]['cat']] += 1
# Undescribed numbers take a category only where their series is unambiguous in the catalogue.
series = {k: c.most_common(1)[0][0] for k, c in seen.items() if sum(c.values()) >= 30 and c.most_common(1)[0][1] / sum(c.values()) >= .98}
print('series', series)
out, used = [], set()
def item(sku, price, b):
    r = base[b]; kind = KIND[r['cat']]; name = r['name'] if len(re.findall('[א-ת]', r['name'])) > 2 else kind or 'אביזר מיזוג'
    if kind and kind not in name: name = f'{kind} {name}'
    d = dict(sku=sku, category=r['cat'], name_he=name, price=price, fitments=fitments(r['name']))
    if b != sku: d['specs'] = f'מספר בקטלוג: {b}'
    if b in imgs: d['image'] = f'/parts/{b}.webp'
    return d
for s, p in prices.items():
    b = base_of(s)
    if b: used.add(b); out.append(item(s, p, b))
    else:
        c = series.get((len(s), s[:2]), 'other'); out.append(dict(sku=s, category=c, name_he=f'{KIND.get(c) or "פריט"} מק"ט {s}', price=p, fitments=[]))
for b in base:
    if b not in used and b not in prices: out.append(item(b, None, b))
out.sort(key=lambda d: ('specs' not in d and not d['fitments'], 'image' not in d))
(ROOT / 'seed/catalog.json').write_text('[\n' + ',\n'.join(json.dumps(d, ensure_ascii=False) for d in out) + '\n]\n')
print(len(base), 'catalogue;', len(prices), 'prices;', len(used), 'catalogue with price;', len(out), 'items;', len(imgs), 'photos')
print(collections.Counter(d['category'] for d in out)); print('with fitment', sum(any(f['model'] for f in d['fitments']) for d in out), 'described', sum('specs' in d or bool(d['fitments']) for d in out))
