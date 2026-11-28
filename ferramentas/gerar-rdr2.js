/* Gera dados/rdr2.js SOMENTE com dados comprovados do modo história de Red Dead Redemption 2.

   Fonte: projeto RDOMap (github.com/jeanropke/RDOMap, licença Unlicense), dados extraídos do jogo.
   Arquivos em ferramentas/rdomap-dados/: singleplayer.json, discoverables.json, shops.json,
   fasttravels.json, pt_BR.json, en.json (commit em COMMIT.txt).

   Níveis de confiança (campo "trust" de cada categoria):
   - 'verificado': duas fontes independentes concordam (ver validação abaixo).
   - 'jogo':       dado extraído do jogo, de uma única fonte.

   Validação feita em 27/11/2026:
   - Ossos, apanhadores de sonhos, rochas entalhadas e túmulos: posições de singleplayer.json comparadas com
     os ícones do mapa do jogo (discoverables.json). Todos os itens batem; maior diferença 0,63 unidade
     (< 0,5% da largura do mapa). O gerador repete essa checagem e falha se algum item divergir.
   - Lojas: cidades conferidas nas tabelas de "Red Dead Redemption 2" da Red Dead Wiki (reddead.fandom.com):
     Gunsmith, General Store, Stable, Barber, Doctor, Butcher, Post Office, Fence, Saloon, Trapper.
     Removidos por não constarem no modo história ou sem confirmação: correio de Armadillo (só Online),
     caçador de Cholla Springs, alfaiates, estúdios de fotografia, loja de iscas, guarda-roupas,
     lojas "honor" e Harriet (Online).

   Uso:  node ferramentas/gerar-rdr2.js [pasta-dos-json]   (padrão: ferramentas/rdomap-dados) */
'use strict';
const fs = require('fs');
const path = require('path');

const src = process.argv[2] || path.join(__dirname, 'rdomap-dados');
const load = (f) => JSON.parse(fs.readFileSync(path.join(src, f), 'utf8').replace(/^\uFEFF/, ''));
const sp = Object.fromEntries(load('singleplayer.json').map((e) => [e.key, e.locations]));
const disc = Object.fromEntries(load('discoverables.json').map((e) => [e.key, e.locations]));
const shops = Object.fromEntries(load('shops.json').map((e) => [e.key, e.locations]));
const fast = load('fasttravels.json');
const pt = load('pt_BR.json');
const en = load('en.json');
const commit = fs.existsSync(path.join(src, 'COMMIT.txt')) ? fs.readFileSync(path.join(src, 'COMMIT.txt'), 'utf8').split(' ')[0].trim() : '';

const clean = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const tr = (k) => clean(pt[k] || en[k] || '');
// Coordenadas: pixels no zoom 3 dos blocos (8 px por unidade). singleplayer/shops: x = lat, y = lng.
const xyLL = (lat, lng) => [Math.round(lng * 80) / 10, Math.round(-lat * 80) / 10];
const xySP = (l) => xyLL(l.x, l.y);
const xyD = (l) => xyLL(l.lat, l.lng);
// nomes de lugares em inglês, como no mapa do jogo; possessivos recebem apóstrofo
const POSSESSIVE = new Set(['beechers', 'coots', 'pikes', 'solomons', 'lonnies', 'macleans', 'watsons', 'willards',
  'jacksons', 'beryls', 'compsons', 'luckys', 'macombs', 'merkins', 'micahs', 'oddfellows', 'radleys', 'rileys',
  'tanners', 'toms', 'venters', 'veterans', 'castors', 'grangers', 'willies', 'grays', 'braithwaites']);
const title = (s) => s.split('_').filter(Boolean).map((w) => {
  const cap = w[0].toUpperCase() + w.slice(1);
  return POSSESSIVE.has(w) ? cap.slice(0, -1) + "'s" : cap;
}).join(' ').replace(/^Mac(\w)/, (m, c) => 'Mac' + c.toUpperCase()).replace(/(\D)(\d+)$/, '$1 $2');

const SRC_RDOMAP = { name: 'RDOMap (dados do jogo)', url: 'https://github.com/jeanropke/RDOMap' };
const SRC_WIKI = { name: 'Red Dead Wiki', url: 'https://reddead.fandom.com' };

// ---------- checagem cruzada: singleplayer.json x ícones do mapa do jogo ----------
function crossCheck(spKey, discKey, tol = 1.0) {
  const a = sp[spKey], b = disc[discKey];
  let worst = 0;
  for (const p of a) {
    const d = Math.min(...b.map((q) => Math.hypot(p.x - q.lat, p.y - q.lng)));
    if (d > tol) throw new Error(`${spKey}: ${p.text} diverge ${d.toFixed(2)} unidades do mapa do jogo`);
    worst = Math.max(worst, d);
  }
  return worst;
}

function spCat(key, id, name, icon, color, trust, checkWith) {
  const locs = sp[key];
  if (!locs) throw new Error('Categoria não encontrada: ' + key);
  let note = '';
  if (checkWith) {
    const worst = crossCheck(key, checkWith);
    note = `Conferido com os ícones do mapa do jogo: ${locs.length} de ${locs.length} batem (diferença máx. ${worst.toFixed(2)} un.).`;
  }
  const repeated = new Set(locs.map((l) => l.text)).size < locs.length;
  const items = locs.map((l, i) => {
    let n = tr(`singleplayer.${l.text}.name`) || name;
    if (repeated) n = `${n} #${i + 1}`;
    const d = tr(`singleplayer.${l.text}.desc`);
    return d ? [n, ...xySP(l), d] : [n, ...xySP(l)];
  });
  return { id, name, icon, color, trust, sources: [SRC_RDOMAP], note, desc: tr(`map.singleplayer.${key}.desc`), img: img(`${key}.png`), items };
}

// ---------- lojas conferidas na Red Dead Wiki ----------
const TOWNS = {
  amd: 'Armadillo', asb: 'Annesburg', ben: 'Benedict Point', blk: 'Blackwater', emr: 'Emerald Ranch',
  rgg: 'Riggs Station', rho: 'Rhodes', roa: 'Roanoke Ridge', scm: 'Scarlett Meadows', sdn: 'Saint Denis',
  str: 'Strawberry', tal: 'Tall Trees', tbl: 'Tumbleweed', thl: "Thieves' Landing", val: 'Valentine',
  van: 'Van Horn', wal: 'Wallace Station',
};
const SPECIAL = {
  shop_sdn_bartender_slum: "Doyle's Tavern — Saint Denis", shop_sdn_bartender: 'Bastille Saloon — Saint Denis',
  shop_val_bartender_keane: "Keane's Saloon — Valentine", shop_val_bartender: "Smithfield's Saloon — Valentine",
  shop_bgv_trapper_1: 'Caçador — Big Valley (oeste de Black Bone Forest)',
  shop_bgv_trapper_2: 'Caçador — leste de Riggs Station',
};
// lojas confirmadas por cidade, conforme a wiki (modo história)
const WIKI_OK = {
  gunsmith: ['val', 'rho', 'sdn', 'asb', 'tbl'],
  general_store: ['tbl', 'amd', 'blk', 'str', 'wal', 'val', 'rho', 'sdn'],
  stable: ['blk', 'sdn', 'scm', 'str', 'tbl', 'val', 'van'],
  barber: ['blk', 'val', 'sdn'],
  doctor: ['val', 'sdn'],
  butcher: ['val', 'sdn', 'rho', 'str', 'blk', 'tbl'],
  post_office: ['val', 'emr', 'rho', 'sdn', 'van', 'asb', 'rgg', 'wal', 'str', 'blk', 'ben'],
  fence: ['rho', 'van', 'sdn', 'emr', 'thl'],
  saloon: ['val', 'sdn', 'rho', 'van', 'blk', 'amd', 'tbl'],
  trapper: ['sdn', 'bgv', 'roa', 'tal'],
};
function shopCat(key, id, name, icon, color, itemName) {
  const ok = WIKI_OK[key];
  const kept = shops[key].filter((l) => ok.includes(/^shop_([a-z]+)_/.exec(l.text)[1]));
  const items = kept.map((l) => [SPECIAL[l.text] || `${itemName} — ${TOWNS[/^shop_([a-z]+)_/.exec(l.text)[1]]}`, ...xySP(l)]);
  return {
    id, name, icon, color, trust: 'verificado', sources: [SRC_RDOMAP, SRC_WIKI],
    // sem descrição: os textos de loja do RDOMap são do Red Dead Online
    note: 'Posição: RDOMap. Existência no modo história: conferida na Red Dead Wiki.', items,
  };
}

// ---------- imagens (ilustrações do compêndio e ícones do RDOMap, domínio público) ----------
// copiadas para imagens/rdr2/ pelo script ferramentas/atualizar.ps1 (lista em imagens-rdr2.json)
const DISPONIVEIS = new Set(fs.existsSync(path.join(src, 'imagens-disponiveis.json')) ? load('imagens-disponiveis.json') : []);
const usadas = new Set();
function img(rel) { // rel: caminho dentro de assets/images/icons/
  const full = 'assets/images/icons/' + rel;
  if (!DISPONIVEIS.has(full)) return null;
  usadas.add(full);
  return 'imagens/rdr2/' + rel.replace(/\//g, '_');
}
const ANIMAL_IMG = { // ícone do mapa -> desenho do compêndio
  red_fox: 'fox_red', fox_grey: 'fox_grey', red_squirrel: 'squirrel_grey', gray_squirrel: 'squirrel_grey', black_squirrel: 'squirrel_black',
  woodpecker_pileated: 'woodpecker_pileated', woodpecker_red: 'woodpecker_redbellied', grizzly: 'bear', black_bear: 'bear_black',
  elk_tule: 'elk_rocky', elk_rocky: 'elk_rocky', bighornram_sierra: 'bighornram_sierra', bighornram_ram_rocky: 'bighornram_rocky',
  bighornram_sheep_rocky: 'bighornram_rocky_f', desert_big_horn_ram: 'bighornram_desert', desert_big_horn_sheep: 'bighornram_desert_f',
  cotton_mouth_snake: 'snakewater', diamond_snake: 'snake', great_horned_owl: 'owl_great', peccary: 'javelina',
  snapping_turtle: 'turtle_snapping', western_turkey_vulture: 'vulture_western', eastern_turkey_vulture: 'vulture_eastern',
  whooping_crane: 'cranewhooping_whooping', alligator: 'alligator_medium', blue_heron: 'heron_greatblue', eagle_bald: 'eagle_bald',
  moose_western_bull: 'moose', western_moose: 'moose', pronghorn: 'pronghorn_american', pronghorn_baja: 'pronghorn_baja',
  pronghorn_sonoran: 'pronghorn_sonoran', seagull_herring: 'seagull_herring', seagull_laughing: 'seagull_laughing',
  seagull_ring: 'seagull_ring_billed', sparrow_eurasian: 'sparrow_eurasian', sparrow_golden: 'sparrow_golden', goose: 'goosecanada',
  hawk_redtailed: 'hawk_redtailed', hawk_roughlegged: 'hawk_roughlegged', owl_coastal: 'owl_coastal', parakeet: 'carolinaparakeet',
  pelican_brown: 'pelican_brown', pelican_white: 'pelican_white', red_boa: 'snakeredboa', spoonbill: 'roseatespoonbill',
  wolf_gray: 'wolf_gray', timber_wolf: 'wolf_timber', bison: 'buffalo', duck_pekin: 'duck_pekin', duck_mallard: 'duck_mallard',
  egret_little: 'egret_little', egret_reddish: 'egret_reddish', egret_snowy: 'egret_snowy', golden_eagle: 'eagle_golden',
  loon_common: 'loon_common', loon_pacific: 'loon_pacific', loon_yellowbilled: 'loon_yellowbilled', oriole_baltimore: 'oriole_baltimore',
  oriole_hooded: 'oriole_hooded', owl_californian: 'owl_californian', tricolour_heron: 'heron_tricolour', band_pigeon: 'pigeon_bandtailed',
  californian_condor: 'californiancondor', cedar_wax_wing: 'cedarwaxwing', ferdelance_snake: 'snakeferdelance', panther_florida: 'panther_florida',
  pheasant_chinese: 'pheasant_chinese', pheasant_ringneck: 'pheasant_ringneck', prairie_chicken: 'prairiechicken',
  blacktailed_rattlesnake: 'snakeblacktailrattle', turtle: 'turtle_snapping', horses: null, songbird_scarlet: 'songbird_scarlet',
  songbird_western: 'songbird_western',
};
function animalImg(name) {
  const k = name.replace(/^animal_/, '').replace(/_photo$/, '');
  const alias = k in ANIMAL_IMG ? ANIMAL_IMG[k] : k;
  return alias ? img(`game/animals/animal_${alias}.png`) : null;
}
const LEGEND_IMG = {
  animal_legendary_bear: 'animal_bear', animal_legendary_beaver: 'animal_beaver', animal_legendary_big_horn: 'animal_bighornram_rocky',
  animal_legendary_boar: 'animal_boar', animal_legendary_buck: 'animal_buck', animal_legendary_buffalo: 'animal_buffalo',
  animal_legendary_white_buffalo: 'animal_buffalo', animal_legendary_bullgator: 'animal_alligator_medium',
  animal_legendary_cougar: 'animal_cougar', animal_legendary_coyote: 'animal_coyote', animal_legendary_elk: 'animal_elk_rocky',
  animal_legendary_fox: 'animal_fox_red', animal_legendary_moose: 'animal_moose', animal_legendary_panther: 'animal_panther',
  animal_legendary_pronghorn: 'animal_pronghorn_american_m', animal_legendary_wolf: 'animal_wolf_gray',
  animal_fish_bass_large_mouth: 'fish_largemouthbass', animal_fish_bass_rock: 'fish_rockbass', animal_fish_bass_small_mouth: 'fish_smallmouthbass',
  animal_fish_bluegill: 'fish_bluegill', animal_fish_catfish_bullhead: 'fish_bullheadcat_brown', animal_fish_catfish_channel: 'fish_channelcatfish',
  animal_fish_gar_long_nose: 'fish_longnosegar', animal_fish_muskie: 'fish_muskie_clear', animal_fish_perch: 'fish_perch',
  animal_fish_pickeral_chain: 'fish_chainpickerel', animal_fish_pickeral_redfin: 'fish_redfinpickerel', animal_fish_pike_northern: 'fish_northernpike',
  animal_fish_salmon_sockeye: 'fish_salmon_sockeye', animal_fish_sturgeon_lake: 'fish_lake_sturgeon', animal_fish_trout_steelhead: 'fish_steelheadtrout',
};
const withImg = (arr, src) => (src ? [...arr.slice(0, 3), arr[3] || '', { img: src }] : arr);

// ---------- lendários (ícones do mapa do jogo) ----------
const LEGEND = {
  animal_legendary_bear: 'Urso lendário Bharati', animal_legendary_beaver: 'Castor lendário',
  animal_legendary_big_horn: 'Carneiro-selvagem lendário', animal_legendary_boar: 'Javali lendário',
  animal_legendary_buck: 'Cervo lendário', animal_legendary_buffalo: 'Bisão lendário Tatanka',
  animal_legendary_white_buffalo: 'Bisão-branco lendário', animal_legendary_bullgator: 'Jacaré lendário (Bull Gator)',
  animal_legendary_cougar: 'Puma lendário', animal_legendary_coyote: 'Coiote lendário',
  animal_legendary_elk: 'Uapiti lendário', animal_legendary_fox: 'Raposa lendária',
  animal_legendary_moose: 'Alce lendário', animal_legendary_panther: 'Pantera lendária Giaguaro',
  animal_legendary_pronghorn: 'Antilocapra lendária', animal_legendary_wolf: 'Lobo lendário',
  animal_fish_bass_large_mouth: 'Achigã-boca-grande lendário (Largemouth Bass)',
  animal_fish_bass_rock: 'Achigã-de-rocha lendário (Rock Bass)',
  animal_fish_bass_small_mouth: 'Achigã-boca-pequena lendário (Smallmouth Bass)',
  animal_fish_bluegill: 'Bluegill lendário', animal_fish_catfish_bullhead: 'Bagre-cabeçudo lendário (Bullhead Catfish)',
  animal_fish_catfish_channel: 'Bagre-do-canal lendário (Channel Catfish)',
  animal_fish_gar_long_nose: 'Peixe-agulha lendário (Longnose Gar)', animal_fish_muskie: 'Muskie lendário',
  animal_fish_perch: 'Perca lendária', animal_fish_pickeral_chain: 'Lúcio-corrente lendário (Chain Pickerel)',
  animal_fish_pickeral_redfin: 'Lúcio-de-barbatana-vermelha lendário (Redfin Pickerel)',
  animal_fish_pike_northern: 'Lúcio-do-norte lendário (Northern Pike)',
  animal_fish_salmon_sockeye: 'Salmão-vermelho lendário (Sockeye Salmon)',
  animal_fish_sturgeon_lake: 'Esturjão-do-lago lendário (Lake Sturgeon)',
  animal_fish_trout_steelhead: 'Truta-arco-íris lendária (Steelhead Trout)',
};
const legend = disc.sp_legendaries;
const legendCat = (fish, id, name, icon, color) => ({
  id, name, icon, color, trust: 'jogo', sources: [SRC_RDOMAP],
  note: 'Ícone do mapa do jogo (área onde o animal aparece).',
  items: legend.filter((l) => l.name.startsWith('animal_fish') === fish).map((l) => {
    if (!LEGEND[l.name]) throw new Error('Lendário sem nome: ' + l.name);
    const base = withImg([LEGEND[l.name], ...xyD(l)], img(`game/animals/${LEGEND_IMG[l.name]}.png`));
    return fish ? base : addReq(base, REQ_LEGEND[l.name] || REQ_LEGEND_PADRAO);
  }),
});

// ---------- rótulos do mapa do jogo ----------
const labels = disc.text;
// tradução dos rótulos descritivos (nomes próprios de lugares continuam como no jogo)
const LABEL_PT = {
  'Abandoned Church': 'Igreja abandonada', 'Abandoned Oil Well': 'Poço de petróleo abandonado',
  'Abandoned Trading Post': 'Entreposto abandonado', 'Abandoned Mission': 'Missão abandonada',
  'Barrel Rider': 'Cavaleiro do barril', 'Braithwaite\'s Secret': 'O segredo dos Braithwaite', 'Brush Fire': 'Incêndio no mato',
  'Circus Wagons': 'Carroças de circo', 'Civil War Battlefield': 'Campo de batalha da Guerra Civil',
  'Civil War Fort': 'Forte da Guerra Civil', 'Crashed Airship': 'Dirigível caído', 'Dead Town': 'Cidade morta',
  'Defaced Graves': 'Túmulos profanados', 'Donkey Lady': 'Mulher-burro', 'Face In Cliff': 'Rosto no penhasco',
  'Face Trees': 'Árvores com rostos', 'Flying Machine': 'Máquina voadora', 'Fossilised Man': 'Homem fossilizado',
  'Frankenstein Monster': 'Monstro de Frankenstein', 'Frozen Settler': 'Colono congelado', 'Giant Remains': 'Restos de gigante',
  'Gray\'s Secret': 'O segredo dos Gray', 'Hand In Swamp': 'Mão no pântano', 'Hermit Woman': 'Mulher eremita',
  'Hidden Tunnel': 'Túnel escondido', 'Indian Burial': 'Sepultura indígena', 'Jesuit Missionary': 'Missionário jesuíta',
  'Mammoth': 'Mamute', 'Meditating Monk': 'Monge meditando', 'Meteor House': 'Casa do meteoro', 'Meteorite': 'Meteorito',
  'Obelisk': 'Obelisco', 'Old World Script': 'Escrita do Velho Mundo', 'One Room Church': 'Igreja de um cômodo',
  'Pagan Ritual': 'Ritual pagão', 'Painting In Cabin': 'Pintura na cabana', 'Phonograph': 'Fonógrafo',
  'Register Rock': 'Pedra dos nomes (Register Rock)', 'Serpent Mound': 'Monte da serpente', 'Sperm Whale': 'Cachalote',
  'Stonehenge': 'Círculo de pedras', 'Strange Statues Painting': 'Pintura das estátuas estranhas',
  'Strange Statues': 'Estátuas estranhas', 'Trading Post': 'Entreposto comercial', 'Trail Trees': 'Árvores de trilha',
  'Trail Trees 2': 'Árvores de trilha 2', 'Trail Trees 3': 'Árvores de trilha 3', 'Trail Trees 4': 'Árvores de trilha 4',
  'Utopian Colony Building': 'Prédio da colônia utópica', 'Warped Tree': 'Árvore retorcida', 'Whale Bone': 'Ossada de baleia',
  'Burned Settlement': 'Povoado incendiado', 'Deserted Farm': 'Fazenda abandonada', 'Fire Lookout Tower': 'Torre de vigia de incêndio',
  'Flattened Cabin': 'Cabana destruída', 'Old Dirty Cabin': 'Cabana velha e suja', 'Roadside Brothel': 'Bordel de beira de estrada',
  'Witches Cauldron': 'Caldeirão das bruxas',
  'Angry Isolationist': 'Eremita furioso', 'Civil War Bride': 'Noiva da Guerra Civil', 'Dead Rivals': 'Rivais mortos',
  'Frozen Explorers': 'Exploradores congelados', 'Gun Fight': 'Tiroteio', 'Happy Family': 'Família feliz',
  'Hungry Bear': 'Urso faminto', 'Identical Twins  01': 'Gêmeos idênticos 1', 'Identical Twins  02': 'Gêmeos idênticos 2',
  'Looney Cult': 'Seita maluca', 'Love Triangle': 'Triângulo amoroso', 'Missing Husband': 'Marido desaparecido',
  'Missing Mountain Man': 'Montanhês desaparecido', 'Poison Leak': 'Vazamento de veneno', 'Rare Fish Shack': 'Cabana do peixe raro',
  'Serial Killer': 'Assassino em série', 'Slave Pen': 'Senzala', 'Starving Children': 'Crianças famintas',
  'Trappers Cabin': 'Cabana dos caçadores', 'Underground Railroad': 'Ferrovia subterrânea (rota de fuga)', '29': 'Cabana 29',
};
const ptLabel = (n) => LABEL_PT[n] || n;

const labelCat = (prefix, id, name, icon, color, strip = prefix) => ({
  id, name, icon, color, trust: 'jogo', sources: [SRC_RDOMAP], note: 'Rótulo do mapa do jogo.',
  items: labels.filter((l) => l.name.replace('discoverabletext_', '').startsWith(prefix))
    .map((l) => [ptLabel(title(l.name.replace('discoverabletext_', '').slice(strip.length))), ...xyD(l)]),
});
const KNOWN_PREFIX = ['hideout_', 'homestead_', 'landmark_', 'settlement_', 'shack_'];
const otherLabels = {
  id: 'outros-locais', name: 'Outros locais do mapa', icon: '🏚️', color: '#6c7489', trust: 'jogo',
  sources: [SRC_RDOMAP], note: 'Rótulo do mapa do jogo.',
  items: labels.filter((l) => !KNOWN_PREFIX.some((p) => l.name.replace('discoverabletext_', '').startsWith(p)))
    .map((l) => [ptLabel(title(l.name.replace('discoverabletext_', '').replace(/^eventarea_/, ''))), ...xyD(l)]),
};

const orchids = Object.keys(sp).filter((k) => k.startsWith('sp_orchid_')).map((k) =>
  spCat(k, k.replace('sp_', '').replace(/_/g, '-'), tr(`singleplayer.${k}.name`) || title(k), '🌸', '#c76bb0', 'jogo'));

// ---------- ervas e habitats (ícones do mapa/compêndio do jogo) ----------
const plantKey = (n) => n.replace(/^veg_(herb|berry|spice|mushroom)_/, '');
const plantTypes = [...new Set(disc.vegetation.map((l) => l.name))]
  .sort((a, b) => (tr(`map.plants.${plantKey(a)}.name`) || plantKey(a)).localeCompare(tr(`map.plants.${plantKey(b)}.name`) || plantKey(b), 'pt'));
const plantCats = plantTypes.map((t) => {
  const name = tr(`map.plants.${plantKey(t)}.name`) || title(plantKey(t));
  const icon = t.includes('_mushroom_') ? '🍄' : t.includes('_berry_') ? '🫐' : '🌿';
  return {
    id: 'erva-' + plantKey(t).replace(/_/g, '-'), name, icon, color: '#4f8f4a', trust: 'jogo', hidden: true,
    sources: [SRC_RDOMAP], note: 'Ícone de planta do mapa do jogo: a erva aparece nesta área.',
    items: disc.vegetation.filter((l) => l.name === t).map((l, i, arr) => withImg([arr.length > 1 ? `${name} #${i + 1}` : name, ...xyD(l)], img(`game/${plantKey(t)}.png`))),
  };
});
// nomes comuns em português para os ícones que o RDOMap não traduz (nome em inglês entre parênteses)
const ANIMAL_PT = {
  alligator: 'Jacaré', band_pigeon: 'Pombo-de-coleira (Band-tailed Pigeon)', bighornram_ram_rocky: 'Carneiro-selvagem das Rochosas (macho)',
  bighornram_sheep_rocky: 'Carneiro-selvagem das Rochosas (fêmea)', bison: 'Bisão', black_bear: 'Urso-negro',
  black_squirrel: 'Esquilo-preto', blacktailed_rattlesnake: 'Cascavel-de-cauda-preta', blue_heron: 'Garça-azul-grande',
  californian_condor: 'Condor-da-califórnia', cedar_wax_wing: 'Tagarela-de-cedro (Cedar Waxwing)',
  cotton_mouth_snake: 'Mocassim-d\'água (Cottonmouth)', desert_big_horn_ram: 'Carneiro-selvagem do deserto (macho)',
  desert_big_horn_sheep: 'Carneiro-selvagem do deserto (fêmea)', diamond_snake: 'Cascavel-diamante', duck_pekin: 'Pato-de-pequim',
  eagle_bald: 'Águia-careca', eastern_turkey_vulture: 'Urubu-de-cabeça-vermelha (oriental)', egret_little: 'Garça-pequena',
  egret_snowy: 'Garça-branca-pequena (Snowy Egret)', elk_tule: 'Uapiti-de-tule', ferdelance_snake: 'Jararaca (Fer-de-lance)',
  golden_eagle: 'Águia-real', goose: 'Ganso-do-canadá', gray_squirrel: 'Esquilo-cinzento', great_horned_owl: 'Corujão-orelhudo',
  grizzly: 'Urso-pardo', hawk_redtailed: 'Gavião-de-cauda-vermelha', hawk_roughlegged: 'Gavião-calçado',
  horses: 'Cavalos selvagens', loon_common: 'Mobelha-grande', loon_yellowbilled: 'Mobelha-de-bico-amarelo',
  moose_western_bull: 'Alce-ocidental (macho)', owl_coastal: 'Coruja-costeira', panther_florida: 'Pantera-da-flórida',
  parakeet: 'Periquito-da-carolina', peccary: 'Cateto (Peccary)', pelican_brown: 'Pelicano-pardo',
  pheasant_chinese: 'Faisão-chinês', prairie_chicken: 'Galinha-das-pradarias', pronghorn: 'Antilocapra',
  pronghorn_baja: 'Antilocapra da Baja', pronghorn_sonoran: 'Antilocapra de Sonora', red_boa: 'Jiboia-vermelha',
  red_fox: 'Raposa-vermelha', red_squirrel: 'Esquilo-vermelho', seagull_laughing: 'Gaivota-alegre (Laughing Gull)',
  seagull_ring: 'Gaivota-de-bico-riscado', snapping_turtle: 'Tartaruga-mordedora', sparrow_golden: 'Pardal-de-coroa-dourada',
  spoonbill: 'Colhereiro', timber_wolf: 'Lobo-cinzento (Timber Wolf)', tricolour_heron: 'Garça-tricolor', turtle: 'Tartaruga',
  western_moose: 'Alce-ocidental', western_turkey_vulture: 'Urubu-de-cabeça-vermelha (ocidental)',
  whooping_crane: 'Grou-americano', woodpecker_pileated: 'Pica-pau-de-crista', woodpecker_red: 'Pica-pau-de-barriga-vermelha',
};
const animalName = (n) => {
  const k = n.replace(/^animal_/, '').replace(/_photo$/, '');
  return ANIMAL_PT[k] || tr(`menu.cmpndm.${n}`) || title(k);
};
const habitats = {
  id: 'habitats', name: 'Habitats de animais', icon: '🦌', color: '#7a6a3a', trust: 'jogo', hidden: true,
  sources: [SRC_RDOMAP], note: 'Ícone de animal do mapa do jogo: a espécie aparece nesta área. Busque pelo nome da espécie.',
  // ícones fora da área do mapa (ilha de Guarma, que não aparece no mapa) ficam de fora
  items: disc.animal.map((l) => withImg([animalName(l.name), ...xyD(l)], animalImg(l.name)))
    .filter((it) => it[1] >= 0 && it[1] <= 1408 && it[2] >= 0 && it[2] <= 1152)
    .sort((a, b) => a[0].localeCompare(b[0], 'pt')),
};

// ---------- requisitos (conferidos na Red Dead Wiki em 27/11/2026) ----------
// New Austin só pode ser explorada no epílogo (Arthur não entra). Contorno em pixels do zoom 3:
// a fronteira com West Elizabeth é o rio Lower Montana (Aurora Basin -> Thieves' Landing -> rio San Luis).
const NEW_AUSTIN = [[560, 678], [580, 722], [600, 760], [650, 779], [700, 800], [735, 815], [775, 845], [775, 1152], [0, 1152], [0, 690]];
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const REQ_NEW_AUSTIN = 'Fica em New Austin: só dá para ir no epílogo, jogando com John (Arthur não pode entrar na região).';
const REQ_CAT = {
  ossos: 'Comece a missão de estranho “A Test of Faith” com Deborah MacGuiness (Heartlands, a partir do capítulo 2). Sem ela, o último osso não pode ser registrado.',
  entalhes: 'Comece “Geology for Beginners” com Francis Sinclair (cabana a noroeste de Strawberry, a partir do capítulo 2). Sem falar com ele, só 9 dos 10 entalhes podem ser registrados.',
  'peixes-lendarios': 'Pegue o mapa dos peixes lendários com Jeremy Gill em “A Fisher of Fish”, missão liberada depois de “A Fisher of Men”.',
  exoticos: 'Pedidos de Algernon Wasp (“Duchesses and other Animals”), ao norte de Saint Denis, disponíveis a partir do capítulo 4.',
};
// lendários: missão que libera cada animal (tabela "Unlocks After" da wiki)
const REQ_LEGEND = {
  animal_legendary_panther: 'Liberado pelo desafio Caçador Mestre 9.',
  animal_legendary_bullgator: 'Liberado depois da missão “That\'s Murfree Country”.',
  animal_legendary_cougar: 'Liberado depois de “The Wheel” (epílogo).',
  animal_legendary_pronghorn: 'Liberado depois de “The Wheel” (epílogo).',
  animal_legendary_buffalo: 'Liberado depois de “The Wheel” (epílogo).',
};
const REQ_LEGEND_PADRAO = 'Liberado depois da missão “Exit Pursued by a Bruised Ego” (capítulo 2).';
// túmulos: missão depois da qual cada túmulo aparece
const REQ_GRAVE = {
  'Arthur Morgan': '“Simple Pleasures”', 'Susan Grimshaw': '“Simple Pleasures”',
  'Jenny Kirk': '“Enter, Pursued by a Memory”', 'Davey Callander': '“Enter, Pursued by a Memory”',
  'Sean MacGuire': '“A Short Walk in a Pretty Town”', 'Kieran Duffy': '“Horsemen, Apocalypses”',
  'Hosea Matthews': '“Fleeting Joy”', 'Lenny Summers': '“Fleeting Joy”', 'Águia Voando': '“My Last Boy”',
};
// junta o requisito no 5º campo do item, preservando imagem e outros extras
function addReq(item, req) {
  const extra = Object.assign({}, item[4] || {});
  extra.req = extra.req ? `${extra.req} ${req}` : req;
  return [item[0], item[1], item[2], item[3] || '', extra];
}
function applyRequirements(groups) {
  let na = 0;
  for (const g of groups) for (const c of g.categories) {
    if (REQ_CAT[c.id]) c.req = REQ_CAT[c.id];
    if (g.id === 'exoticos') c.req = REQ_CAT.exoticos;
    c.items = c.items.map((it) => {
      let out = it;
      if (c.id === 'tumulos') {
        const m = Object.keys(REQ_GRAVE).find((n) => it[0].toLowerCase().includes(n.toLowerCase()));
        if (m) out = addReq(out, `Aparece depois da missão ${REQ_GRAVE[m]}.`);
      }
      if (inPoly(it[1], it[2], NEW_AUSTIN)) { out = addReq(out, REQ_NEW_AUSTIN); out[4].ep = 1; na++; }
      // ep = só no epílogo (camadas de época): New Austin e o que só libera depois de "The Wheel"
      if (/The Wheel/.test((out[4] || {}).req || '')) out[4].ep = 1;
      return out;
    });
  }
  return na;
}

const groups = [
  { id: 'colecionaveis', name: 'Colecionáveis', icon: '⭐', categories: [
    spCat('sp_dino_bones', 'ossos', 'Ossos de dinossauro', '🦴', '#d0c08a', 'verificado', 'collectable_dino_bones'),
    spCat('sp_dreamcatchers', 'apanhadores', 'Apanhadores de sonhos', '🕸️', '#a88f6a', 'verificado', 'collectable_dreamcatcher'),
    spCat('sp_rock_carvings', 'entalhes', 'Rochas entalhadas', '🪨', '#8f8a7a', 'verificado', 'collectable_rock_carving'),
    spCat('sp_graves', 'tumulos', 'Túmulos', '🪦', '#7d8590', 'verificado', 'grave'),
  ]},
  { id: 'animais', name: 'Animais lendários', icon: '🐺', categories: [
    legendCat(false, 'lendarios', 'Animais lendários', '🐺', '#6b8f3a'),
    legendCat(true, 'peixes-lendarios', 'Peixes lendários', '🐟', '#3a7f8f'),
  ]},
  { id: 'exoticos', name: 'Exóticos (Algernon)', icon: '🌸', categories: [
    spCat('sp_alligator_eggs', 'ovos-jacare', 'Ovos de jacaré', '🥚', '#9db35a', 'jogo'),
    ...orchids,
  ]},
  { id: 'ervas', name: 'Ervas e plantas', icon: '🌿', categories: plantCats },
  { id: 'fauna', name: 'Caça e fauna', icon: '🦌', categories: [habitats] },
  { id: 'atividades', name: 'Saques e atividades', icon: '🧰', categories: [
    spCat('sp_wilderness_chests', 'baus', 'Baús na natureza', '🧰', '#5b8cff', 'jogo'),
    spCat('sp_crayfish_holes', 'lagostim', 'Tocas de lagostim', '🦞', '#3c6cf0', 'jogo'),
  ]},
  { id: 'servicos', name: 'Lojas e serviços', icon: '🛒', categories: [
    shopCat('stable', 'estabulos', 'Estábulos', '🐎', '#14a88a', 'Estábulo'),
    shopCat('gunsmith', 'armeiros', 'Armeiros', '🔫', '#d64545', 'Armeiro'),
    shopCat('general_store', 'armazens', 'Armazéns', '🛒', '#e0a040', 'Armazém'),
    shopCat('fence', 'receptadores', 'Receptadores', '🤝', '#7bbf3f', 'Receptador'),
    shopCat('saloon', 'saloons', 'Saloons', '🍺', '#f08a24', 'Saloon'),
    shopCat('butcher', 'acougues', 'Açougues', '🥩', '#c0583a', 'Açougue'),
    shopCat('trapper', 'cacadores', 'Caçadores (Trapper)', '🦌', '#9a6b3f', 'Caçador'),
    shopCat('barber', 'barbearias', 'Barbearias', '💈', '#9a3fb3', 'Barbearia'),
    shopCat('doctor', 'medicos', 'Médicos', '⚕️', '#3fae9a', 'Médico'),
    shopCat('post_office', 'correios', 'Correios', '✉️', '#26a0da', 'Correio'),
  ]},
  { id: 'locais', name: 'Locais', icon: '📍', categories: [
    { id: 'cidades', name: 'Cidades', icon: '📍', color: '#8a93a6', trust: 'jogo', sources: [SRC_RDOMAP],
      note: 'Ponto central da cidade (placa de viagem rápida).',
      items: fast.map((f) => [tr(`${f.text}.name`) || title(f.text.split('.')[1]), ...xySP(f)]) },
    labelCat('hideout_', 'esconderijos', 'Acampamentos e esconderijos', '💀', '#7a3b2e'),
    labelCat('settlement_', 'assentamentos', 'Assentamentos', '🏘️', '#8a7a5a'),
    labelCat('homestead_', 'propriedades', 'Propriedades rurais', '🏠', '#9a8a6a'),
    labelCat('landmark_', 'referencias', 'Pontos de referência', '🗻', '#7a8a7a'),
    labelCat('shack_', 'cabanas', 'Cabanas', '🛖', '#8a6a5a'),
    otherLabels,
    { id: 'misterios', name: 'Mistérios e curiosidades', icon: '❓', color: '#5a6aa0', trust: 'jogo', sources: [SRC_RDOMAP],
      note: 'Ícone de descoberta do mapa do jogo.',
      items: disc.discoverable.map((l) => [ptLabel(title(l.name.replace('discoverable_', ''))), ...xyD(l)]) },
  ]},
];

const emNewAustin = applyRequirements(groups);

// ---------- escrita ----------
const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const lit = (v) => (typeof v === 'string' ? q(v) : JSON.stringify(v));
const catJs = (c) => {
  const head = ['id', 'name', 'icon', 'color', 'trust'].map((k) => `${k}: ${q(c[k])}`).join(', ');
  const extra = [
    c.hidden ? 'hidden: true' : '',
    c.img ? `img: ${q(c.img)}` : '',
    c.req ? `req: ${q(c.req)}` : '',
    `sources: ${JSON.stringify(c.sources)}`,
    c.note ? `note: ${q(c.note)}` : '', c.desc ? `desc: ${q(c.desc)}` : '',
  ].filter(Boolean).join(', ');
  const items = c.items.map((it) => `        [${it.map(lit).join(', ')}],`).join('\n');
  return `      { ${head}, ${extra}, items: [\n${items}\n      ]},`;
};
const body = groups.map((g) =>
  `    { id: ${q(g.id)}, name: ${q(g.name)}, icon: ${q(g.icon)}, categories: [\n${g.categories.map(catJs).join('\n')}\n    ]},`).join('\n');
const all = groups.flatMap((g) => g.categories);
const total = all.reduce((n, c) => n + c.items.length, 0);
const verified = all.filter((c) => c.trust === 'verificado').reduce((n, c) => n + c.items.length, 0);

const out = path.join(__dirname, '..', 'dados', 'rdr2.js');
fs.writeFileSync(out, `/* Red Dead Redemption 2 — ARQUIVO GERADO por ferramentas/gerar-rdr2.js (edite o gerador, não este arquivo).
   Itens: [nome, x, y, descrição]  (x/y em pixels do mapa no zoom 3 dos blocos: 1408x1152)
   Mapa e dados: projeto RDOMap (github.com/jeanropke/RDOMap${commit ? ', commit ' + commit.slice(0, 7) : ''}), licença Unlicense.
   ${total} itens: ${verified} verificados por duas fontes, ${total - verified} extraídos do jogo (fonte única).
   A arte e os nomes do jogo pertencem à Rockstar Games: uso pessoal. */
window.GAMES = window.GAMES || {};
window.GAMES.rdr2 = {
  id: 'rdr2', name: 'Red Dead Redemption 2', short: 'RDR II',
  tiles: { url: 'mapas/rdr2-tiles/{z}/{x}_{y}.webp', minNativeZoom: 1, maxNativeZoom: 7, coordZoom: 3 },
  width: 1408, height: 1152, maxZoom: 8,
  accent: '#b3261e', accent2: '#e0a040', sea: '#d4b78f',
  // estilos de mapa: blocos "detailed" (RDR2Map) e "darkmode" (TDLCTV), ambos distribuídos pelo RDOMap
  styles: [{ id: 'padrao', name: 'Detalhado' }, { id: 'escuro', name: 'Escuro', url: 'mapas/rdr2-tiles-escuro/{z}/{x}_{y}.webp', sea: '#3d3d3d' }],
  credit: '<a href="https://github.com/jeanropke/RDOMap" target="_blank" rel="noopener">RDOMap</a> (Unlicense) · mapas: RDR2Map e TDLCTV · © Rockstar Games',
  notice: 'Só dados do modo história extraídos do jogo. <b>Verificado</b> = duas fontes concordam; <b>do jogo</b> = fonte única.',
  groups: [
${body}
  ],
};
`, 'utf8');
fs.writeFileSync(path.join(src, 'imagens-rdr2.json'), JSON.stringify([...usadas].sort(), null, 0));
console.log(`imagens usadas: ${usadas.size}`);
console.log(`itens em New Austin (só no epílogo): ${emNewAustin}`);
console.log(`rdr2.js gerado: ${total} itens (${verified} verificados, ${total - verified} do jogo)`);
for (const c of all) console.log(`  ${c.trust.padEnd(10)} ${String(c.items.length).padStart(4)}  ${c.name}`);
