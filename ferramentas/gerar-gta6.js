/* Gera dados/gta6.js com todos os locais do GTA 6 da fonte, marcando quais têm PROVA
   (captura de tela do jogo ou fonte citada). Os sem prova levam "nc: 1" (não confirmado) e o site
   só os mostra quando a pessoa liga "Incluir registros sem prova".

   Fonte: Open GTA 6 Map (github.com/fbritoferreira/gta6), licença CC BY 4.0 — dados e mapa-base.
   Arquivos em ferramentas/gta6-dados/: locations.json, categories.json, removed.json (commit em COMMIT.txt).
   Os ids em removed.json ficam de fora.
   Alteração feita aqui (exigida pela CC BY 4.0 informar): marcação de prova pelos critérios acima e
   tradução dos nomes das categorias para o português.

   Uso:  node ferramentas/gerar-gta6.js [pasta-dos-json]   (padrão: ferramentas/gta6-dados) */
'use strict';
const fs = require('fs');
const path = require('path');

const src = process.argv[2] || path.join(__dirname, 'gta6-dados');
const load = (f) => JSON.parse(fs.readFileSync(path.join(src, f), 'utf8').replace(/^\uFEFF/, ''));
const locations = load('locations.json');
const { kinds: kindsFonte } = load('categories.json');
// A fonte joga vários tipos diferentes na categoria "other". Aqui cada tipo vira a sua categoria, no grupo certo.
// Os ids dos locais não mudam, então o progresso já marcado continua valendo. Tipos novos sem regra ficam em "Outros".
const DIVIDIR_OUTROS = [
  // [tipo na fonte (minúsculas), categoria nova (ou existente), grupo, nome, ícone, cor]
  ['yellow loot box', 'lootbox', 'Collectibles', 'Caixas amarelas de saque', '📦', '#f2c94c'],
  ['scoop container', 'scoop', 'Collectibles', 'Contêineres SCOOP', '🔒', '#f4a259'],
  ['luxury watch', 'watch', 'Collectibles', 'Relógios de luxo', '⌚', '#d4af37'],
  ['wyman car', 'wyman', 'Collectibles', 'Peças de carro do Wyman', '🔧', '#9b5de5'],
  ['easter egg', 'easteregg', 'Collectibles', 'Easter eggs e segredos', '🥚', '#06d6a0'],
  ['waink noflusher', 'waink'],
  ['car meet', 'carmeet', 'Activities', 'Encontros de carros', '🚘', '#ef476f'],
  ['kitty litter lab', 'kittylab', 'Crime', 'Laboratórios de Kitty Litter', '🧪', '#8ac926'],
  ['helipad', 'helipad', 'Places', 'Helipontos', '🚁', '#4cc9f0'],
];
const REGRA_OUTROS = new Map(DIVIDIR_OUTROS.map((r) => [r[0], r]));
// Categorias novas que não vêm de "other"
const CATEGORIAS_NOVAS = [
  ['atm', 'Places', 'Caixas eletrônicos', '🏧', '#3fbf73'],
];
// A fonte também cadastra o mesmo tipo de coisa em categorias diferentes (ex.: 158 caixas eletrônicos em
// "shop" e 3 em "bank"; 56 flamingos de cocaína em "package" e 33 em "flamingo"). Aqui cada um vai para a
// categoria do seu tipo, em qualquer categoria de origem. Ids não mudam: o progresso marcado continua valendo.
// { tipo: tipo na fonte (minúsculas) | de + nome: categoria de origem e nome (regex), para: categoria, tipoNovo }
const MOVER = [
  { tipo: 'atm', para: 'atm' },
  { tipo: 'easter egg', para: 'easteregg' },
  { tipo: 'yellow loot box', para: 'lootbox' },
  { tipo: 'vehicle request', para: 'vehicle' },
  { de: 'package', nome: /cocaine flamingo/i, para: 'flamingo', tipoNovo: 'Cocaine Flamingo' },
  { de: 'package', nome: /^easter egg/i, para: 'easteregg', tipoNovo: 'Easter Egg' },
  { de: 'package', nome: /^scoop/i, para: 'scoop', tipoNovo: 'Scoop Container' },
  { de: 'card', nome: /^right wing\b/i, para: 'card', tipoNovo: 'Right Wing card' }, // cadastrada como carta genérica
];
const regraDe = (l) => MOVER.find((r) => (r.tipo ? String(l.type || '').toLowerCase() === r.tipo : l.kind === r.de && r.nome.test(l.name)));
const kindDe = (l) => {
  const r = regraDe(l);
  if (r) return r.para;
  const t = String(l.type || '').toLowerCase();
  return l.kind === 'other' && REGRA_OUTROS.has(t) ? REGRA_OUTROS.get(t)[1] : l.kind;
};
const tipoDe = (l) => regraDe(l)?.tipoNovo || l.type;
const kinds = [...kindsFonte];
DIVIDIR_OUTROS.filter((r) => r.length > 2 && !kinds.some((k) => k.key === r[1]))
  .forEach(([, key, group, name, icon, colour]) => kinds.push({ key, group, name, icon, colour }));
CATEGORIAS_NOVAS.filter(([key]) => !kinds.some((k) => k.key === key))
  .forEach(([key, group, name, icon, colour]) => kinds.push({ key, group, name, icon, colour }));
const districts = load('districts.json');
// traduções para o português (geradas à parte; nomes próprios do jogo continuam em inglês)
const optional = (f) => (fs.existsSync(path.join(src, f)) ? load(f) : {});
const TIPOS = optional('tipos-pt.json');        // tipo de local -> português
const DESCRICOES = optional('descricoes-pt.json'); // descrição original (inglês) -> português
let traduzidas = 0;
// requisitos: frases da descrição que falam de capítulo, missão, edição ou de algo perdível
const REQ_RE = /(\bcap[ií]tulo\s*\d|\bperd[ií]ve(l|is)\b|\bmissable\b|(^|[\s(])s[oó]\s+(fica|abre|aparece|est[aá]|pode|funciona|d[aá])\b|\bapenas\s+(com|na|no|depois|ap[oó]s|durante|como)\b|Ultimate Edition|\bexige\b|\brequer\b|\b[eé] preciso\b|\bprecisa(m)?\s+(ter|completar|terminar|concluir|ser)\b|\bdepois\s+d[aoe]\s+(miss[aã]o|concluir|terminar|completar)|\bap[oó]s\s+(a\s+miss[aã]o|concluir|terminar|completar)|\bdesbloquead[oa]s?\b|\bsomente\b|\bexclusiv[oa]\s+d[ao]\b|\bambos\b|\btanto\s+com\b)/i;
function reqDe(texto) {
  if (!texto) return '';
  const frases = texto.split(/(?<=[.!?])\s+/).filter((f) => REQ_RE.test(f));
  return [...new Set(frases)].slice(0, 2).join(' ');
}
let comRequisito = 0;

// termos genéricos no início do nome (o resto, que é nome próprio do jogo, fica igual)
const NOME_PREFIXO = [
  ['Yellow Loot Box', 'Caixa amarela de saque'], ['Under the Bridge', 'Sob a ponte'], ['Towable ATM', 'Caixa eletrônico rebocável'],
  ['ATM', 'Caixa eletrônico'], ['Meteorite Fragment', 'Fragmento de meteorito'], ['Meteorite', 'Meteorito'], ['Safe', 'Cofre'],
  ['SCOOP Container', 'Contêiner SCOOP'], ['SCOOP Crate', 'Caixote SCOOP'], ['Electric Vehicle Charger', 'Carregador de carro elétrico'],
  ['Ahol Street Art', 'Arte de rua Ahol'], ['Cocaine Flamingo', 'Flamingo de cocaína'], ['Street Food Vendor', 'Vendedor de comida de rua'],
  ['Helipad', 'Heliponto'], ['Luxury Watch', 'Relógio de luxo'], ['Weed Stash', 'Estoque de maconha'], ['Hidden Package', 'Pacote escondido'],
  ['Stunt Jump', 'Salto acrobático'], ['Bank Robbery', 'Assalto a banco'], ['Parachute', 'Paraquedas'], ['Basketball Hoop', 'Cesta de basquete'],
  ['Hoop', 'Cesta'], ['Message in a Bottle', 'Mensagem na garrafa'], ['Treasure', 'Tesouro'], ['Bus Stop', 'Ponto de ônibus'],
  ['Weapon Pickup', 'Arma para pegar'], ['Unique Weapon', 'Arma única'], ['Random Event', 'Evento aleatório'], ['Fishing Spot', 'Ponto de pesca'],
];
function nomePt(n) {
  let out = n;
  for (const [en, pt] of NOME_PREFIXO) {
    if (out === en || out.startsWith(en + ' ') || out.startsWith(en + ':') || out.startsWith(en + '(') || out.startsWith(en + '#') || out.startsWith(en + ' -')) {
      out = pt + out.slice(en.length); break;
    }
  }
  // "Vice City Narcos card #3" -> "Carta Vice City Narcos #3"
  out = out.replace(/^(.+?) card\b/, 'Carta $1');
  return out;
}

const descPt = (d) => { d = (d || '').trim(); if (!d) return ''; if (DESCRICOES[d]) { traduzidas++; return DESCRICOES[d]; } return d; };
const removed = new Set((load('removed.json') || []).map((r) => (typeof r === 'string' ? r : r.id)));
const commit = fs.existsSync(path.join(src, 'COMMIT.txt')) ? fs.readFileSync(path.join(src, 'COMMIT.txt'), 'utf8').trim() : '';
// capturas servidas pelo próprio repositório, na mesma versão (commit) dos dados
// (o site GitHub Pages do projeto às vezes ainda não tem as capturas mais novas)
const BASE = `https://raw.githubusercontent.com/fbritoferreira/gta6/${commit || 'HEAD'}/public/`;

const PT = {
  flamingo: 'Flamingos de cocaína', card: 'Cartas colecionáveis', waink: 'Escaneamentos WAiNK',
  magazine: 'Revistas, livros e quadrinhos', meditation: 'Pontos de meditação', underwater: 'Descobertas subaquáticas',
  kenton: 'Conjuntos Kenton', playlist: 'Playlists únicas', hoop: 'Cestas de basquete', bret: 'Alvos do Bret',
  stunt: 'Acrobacias e saltos', race: 'Corridas', drone: 'Contrarrelógio de drone', range: 'Estandes de tiro',
  arcade: 'Fliperama, sinuca e minigolfe', gang: 'Operações de gangue', bank: 'Bancos e cofres-fortes',
  smash: "Smash 'n' Grabs", store: 'Lojas para assaltar', fence: 'Receptadores e Pay n Spray', other: 'Outros',
  package: 'Pacotes escondidos', meteorite: 'Meteoritos', treasure: 'Tesouros', bottle: 'Mensagens na garrafa',
  bookswap: 'Trocas de livros', mural: 'Murais 1010', streetart: 'Arte de rua Ahol', vehicle: 'Veículos especiais',
  bridge: 'Sob a ponte', knife: 'Voos de faca', basejump: 'Saltos BASE e paraquedas', fishing: 'Pontos de pesca',
  hunting: 'Caça', event: 'Eventos aleatórios', safe: 'Cofres', towatm: 'Caixas eletrônicos rebocáveis',
  payday: 'Empréstimos rápidos', weapon: 'Armas para pegar', safehouse: 'Esconderijos', shop: 'Lojas e serviços',
  food: 'Comida, bares e boates', hotel: 'Hotéis', transport: 'Transporte', civic: 'Polícia, hospitais e governo',
  leisure: 'Lazer e esporte', nature: 'Natureza', building: 'Prédios e pontos de referência',
};
const GROUPS = [
  ['Collectibles', 'colecionaveis', 'Colecionáveis', '⭐'], ['Activities', 'atividades', 'Atividades', '🎯'],
  ['Crime', 'crime', 'Crime', '💰'], ['Places', 'locais', 'Locais', '📍'], ['Other', 'outros', 'Outros', '📌'],
];

const hasProof = (l) => !!(l.screenshot || (l.source_urls && l.source_urls.length));
const all = locations.filter((l) => !removed.has(l.id));
const proven = all.filter(hasProof);
const SRC = { name: 'Open GTA 6 Map (CC BY 4.0)', url: 'https://github.com/fbritoferreira/gta6' };

const groups = GROUPS.map(([key, id, name, icon]) => ({
  id, name, icon,
  categories: kinds.filter((k) => k.group === key).map((k) => {
    const items = all.filter((l) => kindDe(l) === k.key)
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
      .map((l) => {
        const extra = { id: l.id };
        const tipo = tipoDe(l);
        if (tipo) extra.type = TIPOS[tipo] || tipo;
        if (l.area) extra.area = l.area;
        if (l.screenshot) extra.img = BASE + l.screenshot;
        if (l.source_urls && l.source_urls.length) extra.links = l.source_urls;
        if (!hasProof(l)) extra.nc = 1;
        const descricao = descPt(l.description);
        const req = reqDe(descricao);
        if (req) { extra.req = req; comRequisito++; }
        const nome = nomePt(l.name);
        if (nome !== l.name) extra.en = l.name; // nome original, usado também na busca
        return [nome, l.x, l.y, descricao, extra];
      });
    return {
      id: k.key, name: PT[k.key] || k.name, icon: k.icon, color: k.colour, trust: 'comunidade', sources: [SRC],
      note: 'Registro da comunidade. Com prova: captura de tela do jogo ou fonte citada.', items,
    };
  }).filter((c) => c.items.length),
})).filter((g) => g.categories.length);

const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const lit = (v) => (typeof v === 'string' ? q(v) : JSON.stringify(v));
const catJs = (c) => {
  const head = ['id', 'name', 'icon', 'color', 'trust'].map((k) => `${k}: ${q(c[k])}`).join(', ');
  const items = c.items.map((it) => `        [${it.map(lit).join(', ')}],`).join('\n');
  return `      { ${head}, sources: ${JSON.stringify(c.sources)}, note: ${q(c.note)}, items: [\n${items}\n      ]},`;
};
const body = groups.map((g) =>
  `    { id: ${q(g.id)}, name: ${q(g.name)}, icon: ${q(g.icon)}, categories: [\n${g.categories.map(catJs).join('\n')}\n    ]},`).join('\n');
const total = groups.reduce((n, g) => n + g.categories.reduce((m, c) => m + c.items.length, 0), 0);
const withShot = proven.filter((l) => l.screenshot).length;

fs.writeFileSync(path.join(__dirname, '..', 'dados', 'gta6.js'), `/* GTA VI — ARQUIVO GERADO por ferramentas/gerar-gta6.js (edite o gerador, não este arquivo).
   Itens: [nome, x, y, descrição, {id, type, area, img, links}]  (x/y em unidades do mapa: 0–1024)
   Dados e mapa-base: Open GTA 6 Map (github.com/fbritoferreira/gta6${commit ? ', commit ' + commit.slice(0, 7) : ''}), CC BY 4.0.
   Alterado: marcação de prova (${proven.length} com captura de tela ou fonte citada; os demais com nc: 1); categorias traduzidas.
   ${total} de ${locations.length} locais da fonte (removidos de propósito pela fonte ficam de fora). Nomes e arte do jogo: © Rockstar Games. */
window.GAMES = window.GAMES || {};
window.GAMES.gta6 = {
  id: 'gta6', name: 'GTA 6', short: 'GTA VI',
  tiles: { url: 'mapas/gta6-tiles/{z}/{z},{y},{x}.webp', minNativeZoom: 0, maxNativeZoom: 5, coordZoom: 0 },
  width: 1024, height: 1024, maxZoom: 7,
  // escala: a grade é a do gtadb.org (mapa de 32768 m em 1024 unidades), então 1 unidade = 32 m (usado no "Perto daqui")
  metrosPorUnidade: 32,
  defaultStyle: 'oficial', // mapa ao abrir, enquanto a pessoa não escolher outro no seletor
  accent: '#e8542f', accent2: '#ff4fa3', sea: '#015b8e',
  credit: 'Dados e mapa: <a href="https://github.com/fbritoferreira/gta6" target="_blank" rel="noopener">Open GTA 6 Map</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>), filtrado · Mapa oficial: <a href="https://map.gtadb.org" target="_blank" rel="noopener">GTA VI Map Tiles</a> (CC BY 4.0) · © Rockstar Games',
  notice: 'Mostrando todos os locais. Os ${total - proven.length} <b>não confirmados</b> (sem captura de tela nem fonte) têm contorno tracejado; desligue “Incluir sem prova” para ver só os comprovados.',
  // estilos (seletor "Tipo de mapa"): blocos "day" e "night" do Open GTA 6 Map e o mapa oficial remontado pelo
  // gtadb.org ("day", até o nível 6). Os três usam a mesma grade de blocos, então os locais caem no mesmo lugar.
  // Miniaturas: python ferramentas/miniaturas.py. Mapa oficial: python ferramentas/mapa-oficial-gta6.py.
  styles: [
    { id: 'padrao', name: 'Dia', thumb: 'mapas/miniaturas/gta6-dia.webp', desc: 'o mapa do Open GTA 6 Map, cores fortes.' },
    { id: 'escuro', name: 'Noite', url: 'mapas/gta6-tiles-noite/{z}/{z},{y},{x}.webp', sea: '#060a1b', thumb: 'mapas/miniaturas/gta6-noite.webp', desc: 'o mesmo mapa no escuro, para os pinos se destacarem.' },
    { id: 'oficial', name: 'Oficial', url: 'mapas/gta6-oficial/{z}/{z},{y},{x}.jpg', maxNativeZoom: 6, sea: '#2f90b0', dark: false, thumb: 'mapas/miniaturas/gta6-oficial.webp', desc: 'o mapa do jogo, com relevo, contorno dos prédios e pistas; o mais nítido de perto.' },
  ],
  // distritos: contornos aproximados do Open GTA 6 Map (não há dado oficial de limites)
  districts: ${JSON.stringify(districts.map((d) => ({ name: d.name, x: d.x, y: d.y, rings: d.rings })))},
  groups: [
${body}
  ],
};
`, 'utf8');
console.log(`descrições traduzidas: ${traduzidas}`);
console.log(`locais com requisito na descrição: ${comRequisito}`);
console.log(`gta6.js gerado: ${total} locais (${proven.length} com prova, ${withShot} com captura; ${total - proven.length} não confirmados) de ${locations.length}`);
for (const g of groups) console.log(`  ${g.name}: ${g.categories.map((c) => `${c.name} (${c.items.length})`).join(', ')}`);
