"""Miniaturas do seletor "Tipo de mapa" (mapas/miniaturas/*.webp), montadas dos próprios blocos do mapa.
Uso: python ferramentas/miniaturas.py
GTA 6: todos os estilos usam a mesma grade (nível z: 4*2^z blocos de 256 unidades/2^z), então o mesmo recorte
mostra o mesmo lugar em cada estilo."""
import os
from PIL import Image

OUT = 'mapas/miniaturas'
LADO = 192

def gta6(pasta, ext, nome, z=3, centro=(470, 470), raio=150, fundo=(1, 91, 142)):
    """recorte quadrado de 2*raio unidades em volta de centro (unidades do mapa 0-1024)"""
    px = 2 ** z                       # pixels (de bloco 256) por unidade no nível z
    x0, y0 = (centro[0] - raio) * px, (centro[1] - raio) * px
    lado = 2 * raio * px
    im = Image.new('RGB', (lado, lado), fundo)
    for ty in range(int(y0 // 256), int((y0 + lado) // 256) + 1):
        for tx in range(int(x0 // 256), int((x0 + lado) // 256) + 1):
            f = f'{pasta}/{z}/{z},{ty},{tx}.{ext}'
            if not os.path.exists(f):
                continue
            t = Image.open(f).convert('RGB').resize((256, 256), Image.LANCZOS)
            im.paste(t, (int(tx * 256 - x0), int(ty * 256 - y0)))
    im.resize((LADO, LADO), Image.LANCZOS).save(f'{OUT}/{nome}.webp', quality=82)

os.makedirs(OUT, exist_ok=True)
gta6('mapas/gta6-tiles', 'webp', 'gta6-dia')
gta6('mapas/gta6-tiles-noite', 'webp', 'gta6-noite')
gta6('mapas/gta6-oficial', 'jpg', 'gta6-oficial', fundo=(47, 144, 176))
print(sorted(os.listdir(OUT)))
