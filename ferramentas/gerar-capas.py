"""Gera as imagens de capa do blog (imagens/blog/*.jpg) recortando os próprios blocos do mapa.
Uso, na pasta MapaInterativo:   python ferramentas/gerar-capas.py
Precisa do Pillow (pip install pillow)."""
import os
from PIL import Image, ImageDraw, ImageFilter

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, 'imagens', 'blog')
W, H = 1200, 630


def bloco_rdr2(pasta, z, tx, ty):
    f = os.path.join(RAIZ, 'mapas', pasta, str(z), f'{tx}_{ty}.webp')
    return Image.open(f).convert('RGB') if os.path.exists(f) else None


def bloco_gta6(pasta, z, tx, ty):
    f = os.path.join(RAIZ, 'mapas', pasta, str(z), f'{z},{ty},{tx}.webp')
    return Image.open(f).convert('RGB') if os.path.exists(f) else None


def recorte(jogo, pasta, z, cx, cy, w=W, h=H, fundo=(212, 183, 143)):
    """cx, cy nas coordenadas dos itens do site (RDR2: pixels do zoom 3; GTA 6: unidades 0-1024)."""
    if jogo == 'rdr2':
        tam, escala, pega = 256, 2 ** (z - 3), bloco_rdr2
    else:
        tam, escala, pega = 1024, 4 * 2 ** z, bloco_gta6   # cada bloco do GTA 6 tem 1024 px
    px, py = cx * escala, cy * escala
    x0, y0 = int(px - w / 2), int(py - h / 2)
    img = Image.new('RGB', (w, h), fundo)
    for ty in range(y0 // tam, (y0 + h) // tam + 1):
        for tx in range(x0 // tam, (x0 + w) // tam + 1):
            if tx < 0 or ty < 0:
                continue
            b = pega(pasta, z, tx, ty)
            if b:
                img.paste(b, (tx * tam - x0, ty * tam - y0))
    return img


def acabamento(img):
    # escurece as bordas (vinheta) para a capa ficar com cara de foto
    mask = Image.new('L', img.size, 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([-img.width * 0.15, -img.height * 0.35, img.width * 1.15, img.height * 1.35], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(90))
    escuro = Image.new('RGB', img.size, (10, 10, 14))
    return Image.composite(img, Image.blend(img, escuro, 0.55), mask)


def inteiro_gta6(pasta):
    # mapa inteiro no zoom 0 (4096 px) reduzido para a capa
    base = Image.new('RGB', (4096, 4096), (1, 91, 142) if pasta == 'gta6-tiles' else (6, 10, 27))
    for ty in range(4):
        for tx in range(4):
            b = bloco_gta6(pasta, 0, tx, ty)
            if b:
                base.paste(b, (tx * 1024, ty * 1024))
    base = base.crop((700, 900, 3200, 3200)).resize((1371, 1262))
    return base.crop((85, 300, 85 + W, 300 + H))


CAPAS = {
    'gta6-lancamento': lambda: recorte('gta6', 'gta6-tiles', 1, 505, 482),
    'gta6-leonida': lambda: inteiro_gta6('gta6-tiles'),
    'gta6-dupla': lambda: recorte('gta6', 'gta6-tiles-noite', 1, 545, 488),
    'gta6-comunidade': lambda: inteiro_gta6('gta6-tiles-noite'),
    'rdr2-1899': lambda: recorte('rdr2', 'rdr2-tiles', 5, 826, 430),
    'rdr2-ossos': lambda: recorte('rdr2', 'rdr2-tiles', 5, 936, 505),
    'rdr2-lendarios': lambda: recorte('rdr2', 'rdr2-tiles-escuro', 5, 1076, 300, fundo=(61, 61, 61)),
    'rdr2-entalhes': lambda: recorte('rdr2', 'rdr2-tiles', 5, 687, 350),
    'rdr2-tumulos': lambda: recorte('rdr2', 'rdr2-tiles-escuro', 5, 989, 292, fundo=(61, 61, 61)),
    'rdr2-newaustin': lambda: recorte('rdr2', 'rdr2-tiles', 4, 430, 850),
    'rockstar-origens': lambda: None,  # montada abaixo (metade GTA 6, metade RDR2)
}

if __name__ == '__main__':
    os.makedirs(SAIDA, exist_ok=True)
    for nome, fazer in CAPAS.items():
        if nome == 'rockstar-origens':
            esq = recorte('gta6', 'gta6-tiles', 1, 505, 482, w=W // 2)
            dir_ = recorte('rdr2', 'rdr2-tiles', 5, 1213, 660, w=W // 2)
            img = Image.new('RGB', (W, H))
            img.paste(esq, (0, 0)); img.paste(dir_, (W // 2, 0))
            ImageDraw.Draw(img).line([(W // 2, 0), (W // 2, H)], fill=(255, 209, 102), width=6)
        else:
            img = fazer()
        acabamento(img).save(os.path.join(SAIDA, nome + '.jpg'), quality=82, optimize=True, progressive=True)
        print('capa:', nome)


# ---------- capas ligadas ao assunto (versão 2) ----------
import json, subprocess

def cobrir(img, w=W, h=H):
    """Redimensiona e recorta para preencher w x h (como object-fit: cover)."""
    r = max(w / img.width, h / img.height)
    img = img.resize((int(img.width * r + 0.5), int(img.height * r + 0.5)), Image.LANCZOS)
    x, y = (img.width - w) // 2, (img.height - h) // 2
    return img.crop((x, y, x + w, y + h))


def sombra(base, caixa, raio=30, opac=170):
    sh = Image.new('L', base.size, 0)
    ImageDraw.Draw(sh).rectangle(caixa, fill=opac)
    sh = sh.filter(ImageFilter.GaussianBlur(raio))
    preto = Image.new('RGB', base.size, (0, 0, 0))
    return Image.composite(preto, base, sh)


def capa_poster_leonida():
    # pôster oficial inteiro sobre um fundo desfocado dele mesmo
    poster = Image.open(os.path.join(RAIZ, 'mapas', 'gta6.jpg')).convert('RGB')
    fundo = cobrir(poster).filter(ImageFilter.GaussianBlur(28))
    fundo = Image.blend(fundo, Image.new('RGB', fundo.size, (8, 20, 40)), 0.35)
    alt = H - 40
    larg = int(poster.width * alt / poster.height)
    p2 = poster.resize((larg, alt), Image.LANCZOS)
    x, y = (W - larg) // 2, 20
    fundo = sombra(fundo, (x + 8, y + 14, x + larg + 8, y + alt + 14))
    fundo.paste(p2, (x, y))
    return fundo


def capa_arte(nome):
    return cobrir(Image.open(os.path.join(RAIZ, 'imagens', 'gta6', nome)).convert('RGB'))


def mapa_escuro_rdr2(z=3):
    # mapa escuro inteiro do RDR2 (zoom 3: 1408 x 1152 px)
    base = Image.new('RGB', (1408, 1152), (61, 61, 61))
    pasta = os.path.join(RAIZ, 'mapas', 'rdr2-tiles-escuro', str(z))
    for f in os.listdir(pasta):
        tx, ty = map(int, f.split('.')[0].split('_'))
        base.paste(Image.open(os.path.join(pasta, f)).convert('RGB'), (tx * 256, ty * 256))
    return base


def itens_rdr2(cat_id):
    js = os.path.join(RAIZ, 'dados', 'rdr2.js')
    saida = subprocess.check_output(['node', '-e', f"global.window={{}};require({json.dumps(js)});"
        f"const c=window.GAMES.rdr2.groups.flatMap(g=>g.categories).find(c=>c.id==={json.dumps(cat_id)});"
        "console.log(JSON.stringify(c.items.map(i=>[i[1],i[2]])))"])
    return json.loads(saida)


def capa_pontos(cat_id, cor, icone=None):
    # mapa escuro com todos os pontos da categoria, enquadrado na terra
    base = mapa_escuro_rdr2()
    d = ImageDraw.Draw(base)
    for x, y in itens_rdr2(cat_id):
        d.ellipse([x - 13, y - 13, x + 13, y + 13], fill=(0, 0, 0))
        d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=cor, outline=(255, 255, 255), width=3)
    img = base.crop((60, 120, 1408, 120 + int(1348 * H / W))).resize((W, H), Image.LANCZOS)
    if icone:
        ic = Image.open(os.path.join(RAIZ, 'imagens', 'rdr2', icone)).convert('RGBA').resize((150, 150), Image.NEAREST)
        img.paste(ic, (W - 190, 34), ic)
    return img


def capa_desenhos(arquivos, fundo_xy=(826, 430)):
    # desenhos do compêndio em destaque sobre o mapa escuro
    fundo = recorte('rdr2', 'rdr2-tiles-escuro', 4, *fundo_xy, fundo=(61, 61, 61))
    fundo = Image.blend(fundo, Image.new('RGB', fundo.size, (12, 12, 14)), 0.55)
    n = len(arquivos)
    tam = 430 if n == 1 else 300
    passo = W // (n + 1)
    for i, a in enumerate(arquivos):
        ic = Image.open(os.path.join(RAIZ, 'imagens', 'rdr2', a)).convert('RGBA').resize((tam, tam), Image.LANCZOS)
        fundo.paste(ic, (passo * (i + 1) - tam // 2, (H - tam) // 2), ic)
    return fundo


def capa_inteiro_gta6_noite():
    # mapa noturno inteiro de Leonida, centralizado na ilha
    base = Image.new('RGB', (4096, 4096), (6, 10, 27))
    for ty in range(4):
        for tx in range(4):
            b = bloco_gta6('gta6-tiles-noite', 0, tx, ty)
            if b:
                base.paste(b, (tx * 1024, ty * 1024))
    cx, cy, alt = 400 * 4, 488 * 4, 600 * 4   # centro e altura do recorte, em pixels do zoom 0
    larg = int(alt * W / H)
    img = Image.new('RGB', (larg, alt), (6, 10, 27))
    img.paste(base.crop((cx - larg // 2, cy - alt // 2, cx + larg // 2, cy + alt // 2)), (0, 0))
    return img.resize((W, H), Image.LANCZOS)


def capa_origens():
    esq = cobrir(Image.open(os.path.join(RAIZ, 'imagens', 'gta6', 'jason-lucia-a-postos.jpg')).convert('RGB'), W // 2, H)
    dir_ = capa_desenhos(['game_animals_animal_wolf_gray.png'])
    dir_ = dir_.crop((W // 4, 0, W // 4 + W // 2, H))
    img = Image.new('RGB', (W, H)); img.paste(esq, (0, 0)); img.paste(dir_, (W // 2, 0))
    ImageDraw.Draw(img).line([(W // 2, 0), (W // 2, H)], fill=(255, 209, 102), width=6)
    return img


def capa_comunidade_gta6():
    # mapa noturno de Leonida com todos os locais registrados pela comunidade
    z, esc = 1, 8                      # zoom 1: 8 px por unidade
    cx, cy, alt_u = 470, 520, 330      # centro e altura do recorte, em unidades do mapa
    larg_u = alt_u * W / H
    x0, y0 = int((cx - larg_u / 2) * esc), int((cy - alt_u / 2) * esc)
    w, h = int(larg_u * esc), int(alt_u * esc)
    base = Image.new('RGB', (w, h), (6, 10, 27))
    for ty in range(y0 // 1024, (y0 + h) // 1024 + 1):
        for tx in range(x0 // 1024, (x0 + w) // 1024 + 1):
            b = bloco_gta6('gta6-tiles-noite', z, tx, ty)
            if b:
                base.paste(b, (tx * 1024 - x0, ty * 1024 - y0))
    js = os.path.join(RAIZ, 'dados', 'gta6.js')
    pts = json.loads(subprocess.check_output(['node', '-e', f"global.window={{}};require({json.dumps(js)});"
        "const it=window.GAMES.gta6.groups.flatMap(g=>g.categories).flatMap(c=>c.items.map(i=>[i[1],i[2],c.color,!!(i[4]&&i[4].nc)]));"
        "console.log(JSON.stringify(it))"]))
    brilho = Image.new('RGB', (w, h), (0, 0, 0))
    d = ImageDraw.Draw(brilho)
    pontos = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    dp = ImageDraw.Draw(pontos)
    for x, y, cor, nc in pts:
        px, py = (x * esc) - x0, (y * esc) - y0
        if not (0 <= px < w and 0 <= py < h):
            continue
        c = tuple(int(cor[i:i + 2], 16) for i in (1, 3, 5))
        r = 9 if nc else 13
        d.ellipse([px - r * 2, py - r * 2, px + r * 2, py + r * 2], fill=c)
        dp.ellipse([px - r, py - r, px + r, py + r], fill=c + (235,), outline=(255, 255, 255, 200), width=2)
    brilho = brilho.filter(ImageFilter.GaussianBlur(18))
    from PIL import ImageChops
    base = ImageChops.add(base, Image.blend(Image.new('RGB', (w, h)), brilho, 0.55))
    base.paste(pontos, (0, 0), pontos)
    return base.resize((W, H), Image.LANCZOS)


def capa_epilogo():
    # mapa escuro do RDR2 com New Austin (área só do epílogo) destacada e os pontos do epílogo
    NEW_AUSTIN = [(560, 678), (580, 722), (600, 760), (650, 779), (700, 800), (735, 815), (775, 845), (775, 1152), (0, 1152), (0, 690)]
    mapa = mapa_escuro_rdr2()
    mascara = Image.new('L', mapa.size, 0)
    ImageDraw.Draw(mascara).polygon(NEW_AUSTIN, fill=255)
    # tinge só o que é mapa desenhado (o fundo liso fora do mapa fica de fora)
    from PIL import ImageChops
    terra = ImageChops.difference(mapa, Image.new('RGB', mapa.size, (61, 61, 61))).convert('L').point(lambda v: 255 if v > 14 else 0)
    terra = terra.filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(5))
    mascara = ImageChops.multiply(mascara.filter(ImageFilter.GaussianBlur(3)), terra)
    fora = Image.blend(mapa, Image.new('RGB', mapa.size, (0, 0, 0)), 0.55)
    dentro = Image.blend(mapa, Image.new('RGB', mapa.size, (230, 140, 50)), 0.18)
    base = Image.composite(dentro, fora, mascara).convert('RGBA')
    camada = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    d.line(NEW_AUSTIN[:6], fill=(255, 170, 70, 230), width=5)  # só a fronteira (rio), não as bordas do mapa
    js = os.path.join(RAIZ, 'dados', 'rdr2.js')
    pts = json.loads(subprocess.check_output(['node', '-e', f"global.window={{}};require({json.dumps(js)});"
        "const c=window.GAMES.rdr2.groups.flatMap(g=>g.categories).filter(c=>!c.hidden);"
        "console.log(JSON.stringify(c.flatMap(c=>c.items.filter(i=>i[4]&&i[4].ep).map(i=>[i[1],i[2]]))))"]))
    for x, y in pts:
        d.ellipse([x - 11, y - 11, x + 11, y + 11], fill=(0, 0, 0, 255))
        d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=(255, 196, 90, 255), outline=(255, 255, 255, 255), width=2)
    base = Image.alpha_composite(base, camada).convert('RGB')
    alt = 640
    larg = int(alt * W / H)
    y0 = 1152 - alt - 20
    return base.crop((0, y0, larg, y0 + alt)).resize((W, H), Image.LANCZOS)


CAPAS2 = {
    'gta6-guia': lambda: capa_arte('postal-vice-city.jpg'),
    'rdr2-epilogo': capa_epilogo,
    'rdr2-apanhadores': lambda: capa_pontos('apanhadores', (168, 143, 106), 'sp_dreamcatchers.png'),
    'gta6-lancamento': lambda: capa_arte('capa-oficial.jpg'),
    'gta6-leonida': capa_poster_leonida,
    'gta6-dupla': lambda: capa_arte('jason-lucia-terraco.jpg'),
    'gta6-comunidade': capa_comunidade_gta6,
    'rdr2-1899': lambda: capa_desenhos(['game_animals_animal_wolf_gray.png', 'game_animals_animal_buck.png', 'game_animals_animal_bear.png']),
    'rdr2-lendarios': lambda: capa_desenhos(['game_animals_animal_bear.png'], (1076, 300)),
    'rdr2-ossos': lambda: capa_pontos('ossos', (208, 192, 138), 'sp_dino_bones.png'),
    'rdr2-entalhes': lambda: capa_pontos('entalhes', (180, 172, 150), 'sp_rock_carvings.png'),
    'rdr2-tumulos': lambda: capa_pontos('tumulos', (150, 160, 175), 'sp_graves.png'),
    'rockstar-origens': capa_origens,
    # rdr2-newaustin: mantém a capa de mapa (o mapa é o assunto do post)
}
SEM_VINHETA = {'gta6-lancamento', 'gta6-dupla', 'gta6-leonida'}

if __name__ == '__main__':
    for nome, fazer in CAPAS2.items():
        img = fazer()
        if nome not in SEM_VINHETA:
            img = acabamento(img)
        img.save(os.path.join(SAIDA, nome + '.jpg'), quality=84, optimize=True, progressive=True)
        print('capa v2:', nome)
