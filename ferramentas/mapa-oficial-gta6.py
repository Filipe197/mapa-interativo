"""Mapa "Oficial" do GTA 6: baixa os blocos do mapa oficial remontado pelo gtadb.org (pasta maps/tiles/6/day do
repositório github.com/rolux/gtadb.org, licença CC BY 4.0 — LICENSE-DATA) e copia para
mapas/gta6-oficial/{z}/{z},{y},{x}.jpg, sem recomprimir (a qualidade fica a original).

A grade do gtadb (mapa de 32768 m, nível 0 = 4x4 blocos de 256 px) é a mesma do Open GTA 6 Map que o site usa
(1 unidade = 32 m), então os blocos entram sem conversão de coordenadas e os locais caem no mesmo lugar.
Conferido comparando o contorno da terra dos dois mapas: escala 1,000 e deslocamento 0.

Uso: python ferramentas/mapa-oficial-gta6.py [pasta-de-cache]
  (sem pasta, usa ferramentas/cache-gtadb; blocos já baixados não são baixados de novo)"""
import os
import shutil
import sys
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from urllib.error import HTTPError

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, 'ferramentas', 'cache-gtadb')
SAIDA = os.path.join(RAIZ, 'mapas', 'gta6-oficial')
URL = 'https://raw.githubusercontent.com/rolux/gtadb.org/main/maps/tiles/6/day/{p}'
# faixas de blocos que existem em cada nível (as mesmas que o site do gtadb usa: maps/maps.js, tileSetRanges.day)
FAIXAS = {0: [[0, 0], [2, 3]], 1: [[1, 1], [5, 6]], 2: [[2, 2], [10, 12]], 3: [[4, 4], [20, 25]],
          4: [[8, 8], [41, 51]], 5: [[17, 17], [83, 103]], 6: [[34, 34], [167, 206]]}


def caminhos():
    for z, ((x0, y0), (x1, y1)) in FAIXAS.items():
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                yield z, f'{z}/{z},{y},{x}'


def baixar(item):
    z, p = item
    dest = os.path.join(CACHE, 'day', p + '.jpg')
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    try:
        with urlopen(URL.format(p=p + '.jpg'), timeout=60) as r:
            dados = r.read()
    except HTTPError as e:
        if e.code == 404:
            return  # bloco que não existe (canto da faixa)
        raise
    with open(dest, 'wb') as f:
        f.write(dados)


def copiar(item):
    z, p = item
    src = os.path.join(CACHE, 'day', p + '.jpg')
    dst = os.path.join(SAIDA, p + '.jpg')
    if not os.path.exists(src) or os.path.getsize(src) == 0 or os.path.exists(dst):
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)


itens = list(caminhos())
with ThreadPoolExecutor(32) as ex:
    list(ex.map(baixar, itens))
for item in itens:
    copiar(item)
n = sum(len(fs) for _, _, fs in os.walk(SAIDA))
print(f'{n} blocos em {SAIDA}')
