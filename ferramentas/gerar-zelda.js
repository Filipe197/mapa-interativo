// Gera dados/zelda.js — The Legend of Zelda: Ocarina of Time (remake de 2026 para Nintendo Switch 2).
//
// Fonte da lista: OoT Randomizer (MIT), arquivo LocationList.py, só os locais da versão normal (sem
// Master Quest). Os totais batem com a Zelda Wiki: 100 Skulltulas Douradas, 36 Pedaços de Coração,
// 12 músicas, 6 Grandes Fadas e 8 Recipientes de Coração dos chefes.
// As posições são por REGIÃO, sobre o mapa oficial de Hyrule do remake (Zelda Wiki, "OoTNS2 Map of Hyrule"):
// o ponto mostra a região, e a descrição diz onde procurar dentro dela.
//
// Uso: node ferramentas/gerar-zelda.js  (lê ferramentas/zelda-dados/LocationList.py)
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'zelda-regioes.json'), 'utf8').replace(/^﻿/, ''));
const R = CFG.regioes;
const LISTA = path.join(__dirname, 'zelda-dados', 'LocationList.py');
const src = fs.readFileSync(LISTA, 'utf8');

// ---------- lê o LocationList.py ----------
// cada linha: ("Nome", ("Tipo", cena, flag, endereços, 'Item', ("Região", "Categoria", ...))),
const linhas = [];
for (const m of src.matchAll(/\("([^"]+)",\s*\("([^"]+)",[^']*'([^']+)',\s*\(([^)]*)\)/g)) {
  const [, nome, tipo, item, cats] = m;
  linhas.push({ nome, tipo, item, cats: cats.split(',').map((c) => c.trim().replace(/^"|"$/g, '')).filter(Boolean) });
}
// a regex não pega a linha da música de Impa (tem endereços em tupla); conferida à mão no arquivo
if (!linhas.some((l) => l.nome === 'Song from Impa') && /"Song from Impa"[^\n]*'Zeldas Lullaby'[^\n]*"Hyrule Castle"/.test(src)) {
  linhas.push({ nome: 'Song from Impa', tipo: 'Song', item: 'Zeldas Lullaby', cats: ['Hyrule Castle', 'Songs'] });
}
const normal = linhas.filter((l) => !/ MQ /.test(l.nome) && !l.nome.startsWith('MQ'));
const regiao = (l) => l.cats[0];

// ---------- traduções ----------
const GS = {
  'KF GS Know It All House': 'na parede da Casa dos Sabichões (à noite)',
  'KF GS Bean Patch': 'no canteiro de terra fofa (solte insetos)',
  'KF GS House of Twins': 'na parede da casa dos gêmeos (adulto, à noite)',
  'LW GS Bean Patch Near Bridge': 'no canteiro perto da ponte (solte insetos)',
  'LW GS Bean Patch Near Theater': 'no canteiro perto do teatro dos Deku (solte insetos)',
  'LW GS Above Theater': 'acima do teatro dos Deku (adulto, à noite)',
  'SFM GS': 'na parede do labirinto do prado (adulto, à noite)',
  'HF GS Cow Grotto': 'na gruta da vaca, perto do Lago Hylia',
  'HF GS Near Kak Grotto': 'na gruta perto do caminho de Kakariko',
  'Market GS Guard House': 'dentro da casa dos guardas, num caixote',
  'HC GS Tree': 'na árvore perto da entrada do castelo (à noite)',
  'HC GS Storms Grotto': 'na gruta aberta com a Canção das Tempestades',
  'LLR GS House Window': 'na janela da casa do rancho (à noite)',
  'LLR GS Tree': 'na árvore do rancho (à noite)',
  'LLR GS Rain Shed': 'na parede do galpão (à noite)',
  'LLR GS Back Wall': 'no muro dos fundos (à noite)',
  'Kak GS Tree': 'na árvore do centro da vila (à noite)',
  'Kak GS Near Gate Guard': 'perto do guarda do portão da Montanha da Morte (à noite)',
  'Kak GS Watchtower': 'na torre de vigia (à noite)',
  'Kak GS Skulltula House': 'na parede da Casa das Skulltulas (à noite)',
  'Kak GS House Under Construction': 'na casa em construção (à noite)',
  'Kak GS Above Impas House': 'em cima da casa de Impa (adulto, à noite)',
  'Graveyard GS Bean Patch': 'no canteiro do cemitério (solte insetos)',
  'Graveyard GS Wall': 'na parede do fundo do cemitério (à noite)',
  'DMT GS Near Kak': 'na pedra perto da entrada vinda de Kakariko',
  'DMT GS Bean Patch': 'no canteiro perto da Caverna Dodongo (solte insetos)',
  'DMT GS Above Dodongos Cavern': 'acima da entrada da Caverna Dodongo (adulto, à noite)',
  'DMT GS Falling Rocks Path': 'no caminho das pedras que caem (adulto, à noite)',
  'GC GS Center Platform': 'na plataforma central da cidade',
  'GC GS Boulder Maze': 'no labirinto de pedras, atrás de uma pedra',
  'DMC GS Crate': 'num caixote perto da entrada da cratera',
  'DMC GS Bean Patch': 'no canteiro da cratera (solte insetos)',
  'ZR GS Tree': 'na árvore perto da entrada do rio',
  'ZR GS Ladder': 'na escada perto da cachoeira (adulto, à noite)',
  'ZR GS Near Raised Grottos': 'perto das grutas no alto (adulto, à noite)',
  'ZR GS Above Bridge': 'acima da ponte (adulto, à noite)',
  'ZD GS Frozen Waterfall': 'na cachoeira congelada (adulto, à noite)',
  'ZF GS Above the Log': 'acima do tronco (à noite)',
  'ZF GS Tree': 'na árvore da fonte',
  'ZF GS Hidden Cave': 'na caverna escondida (adulto)',
  'LH GS Bean Patch': 'no canteiro do lago (solte insetos)',
  'LH GS Lab Wall': 'na parede do laboratório (à noite)',
  'LH GS Small Island': 'na ilhota (à noite)',
  'LH GS Lab Crate': 'num caixote no fundo do tanque do laboratório (adulto)',
  'LH GS Tree': 'na árvore alta (adulto, à noite)',
  'GV GS Small Bridge': 'perto da pontezinha (à noite)',
  'GV GS Bean Patch': 'no canteiro do vale (solte insetos)',
  'GV GS Behind Tent': 'atrás da tenda do carpinteiro (adulto, à noite)',
  'GV GS Pillar': 'no pilar de pedra (adulto, à noite)',
  'GF GS Top Floor': 'no último andar da fortaleza (adulto, à noite)',
  'GF GS Archery Range': 'no campo de arco e flecha a cavalo (adulto, à noite)',
  'Wasteland GS': 'dentro da construção no meio do deserto',
  'Colossus GS Bean Patch': 'no canteiro do colosso (solte insetos)',
  'Colossus GS Tree': 'na árvore do oásis (adulto, à noite)',
  'Colossus GS Hill': 'no morro (adulto, à noite)',
  'OGC GS': 'perto da entrada do castelo (adulto)',
  'Deku Tree GS Compass Room': 'na sala da bússola',
  'Deku Tree GS Basement Vines': 'nas trepadeiras do porão',
  'Deku Tree GS Basement Gate': 'atrás do portão do porão',
  'Deku Tree GS Basement Back Room': 'na sala dos fundos do porão',
  'Dodongos Cavern GS Side Room Near Lower Lizalfos': 'na sala lateral perto dos Lizalfos de baixo',
  'Dodongos Cavern GS Scarecrow': 'no alto, perto do espantalho',
  'Dodongos Cavern GS Alcove Above Stairs': 'no nicho acima da escada',
  'Dodongos Cavern GS Vines Above Stairs': 'nas trepadeiras acima da escada',
  'Dodongos Cavern GS Back Room': 'na sala dos fundos',
  'Jabu Jabus Belly GS Water Switch Room': 'na sala do interruptor de água',
  'Jabu Jabus Belly GS Lobby Basement Lower': 'no porão da entrada, embaixo',
  'Jabu Jabus Belly GS Lobby Basement Upper': 'no porão da entrada, em cima',
  'Jabu Jabus Belly GS Near Boss': 'perto da sala do chefe',
  'Bottom of the Well GS West Inner Room': 'na sala interna oeste',
  'Bottom of the Well GS East Inner Room': 'na sala interna leste',
  'Bottom of the Well GS Like Like Cage': 'na jaula do Like Like',
  'Forest Temple GS First Room': 'na primeira sala',
  'Forest Temple GS Lobby': 'no saguão principal',
  'Forest Temple GS Raised Island Courtyard': 'no pátio, na ilha elevada',
  'Forest Temple GS Level Island Courtyard': 'no pátio, na ilha baixa',
  'Forest Temple GS Basement': 'no porão',
  'Fire Temple GS Boss Key Loop': 'no caminho da chave do chefe',
  'Fire Temple GS Song of Time Room': 'na sala da Canção do Tempo',
  'Fire Temple GS Boulder Maze': 'no labirinto de pedras',
  'Fire Temple GS Scarecrow Climb': 'na subida do espantalho',
  'Fire Temple GS Scarecrow Top': 'no topo, depois do espantalho',
  'Water Temple GS Behind Gate': 'atrás do portão',
  'Water Temple GS Near Boss Key Chest': 'perto do baú da chave do chefe',
  'Water Temple GS Central Pillar': 'no pilar central',
  'Water Temple GS Falling Platform Room': 'na sala das plataformas que caem',
  'Water Temple GS River': 'no rio dentro do templo',
  'Shadow Temple GS Invisible Blades Room': 'na sala das lâminas invisíveis',
  'Shadow Temple GS Falling Spikes Room': 'na sala dos espinhos que caem',
  'Shadow Temple GS Single Giant Pot': 'no pote gigante sozinho',
  'Shadow Temple GS Near Ship': 'perto do barco',
  'Shadow Temple GS Triple Giant Pot': 'nos três potes gigantes',
  'Spirit Temple GS Metal Fence': 'atrás da grade de metal',
  'Spirit Temple GS Sun on Floor Room': 'na sala do sol no chão',
  'Spirit Temple GS Hall After Sun Block Room': 'no corredor depois da sala do bloco do sol',
  'Spirit Temple GS Lobby': 'no saguão',
  'Spirit Temple GS Boulder Room': 'na sala das pedras rolantes',
  'Ice Cavern GS Spinning Scythe Room': 'na sala da foice giratória',
  'Ice Cavern GS Heart Piece Room': 'na sala do Pedaço de Coração',
  'Ice Cavern GS Push Block Room': 'na sala do bloco de empurrar',
};
const POH = {
  'LW Ocarina Memory Game': 'Jogo de memória da ocarina com os Skull Kids (criança)',
  'LW Skull Kid': 'Toque a Canção de Saria para o Skull Kid no toco (criança)',
  'HF Tektite Grotto Freestanding PoH': 'No fundo d’água da gruta do Tektite (precisa das Botas de Ferro)',
  'HF Deku Scrub Grotto': 'Compre do Deku na gruta perto do Rancho Lon Lon',
  'Market Bombchu Bowling Second Prize': 'Segundo prêmio do boliche de Bombchus',
  'Market Lost Dog': 'Devolva o cachorro perdido à moça do mercado (criança, à noite)',
  'Market Treasure Chest Game Reward': 'Prêmio do jogo dos baús do tesouro',
  'LLR Freestanding PoH': 'No celeiro, entre os caixotes (criança)',
  'Kak Impas House Freestanding PoH': 'Na casa de Impa, no curral da vaca',
  'Kak Windmill Freestanding PoH': 'No alto do moinho de vento',
  'Kak Man on Roof': 'Fale com o homem no telhado',
  'Kak 50 Gold Skulltula Reward': 'Recompensa por 50 Skulltulas Douradas, na Casa das Skulltulas',
  'Graveyard Heart Piece Grave Chest': 'No túmulo aberto com a Canção do Sol',
  'Graveyard Freestanding PoH': 'No alto da muralha do cemitério',
  'Graveyard Dampe Gravedigging Tour': 'Tour de escavação com Dampé (criança, à noite)',
  'Graveyard Dampe Race Freestanding PoH': 'Corrida contra o fantasma de Dampé (adulto)',
  'DMT Freestanding PoH': 'Acima da entrada da Caverna Dodongo',
  'GC Pot Freestanding PoH': 'No pote giratório (acerte uma bomba)',
  'DMC Volcano Freestanding PoH': 'No topo do vulcão (com feijão mágico)',
  'DMC Wall Freestanding PoH': 'Num nicho na parede da cratera',
  'ZR Frogs in the Rain': 'Toque a Canção das Tempestades para os sapos',
  'ZR Frogs Ocarina Game': 'Jogo de ocarina com os sapos',
  'ZR Near Open Grotto Freestanding PoH': 'No alto, perto da gruta aberta',
  'ZR Near Domain Freestanding PoH': 'Perto da cachoeira do Domínio Zora',
  'ZD Chest': 'Jogo das tochas (acenda todas)',
  'ZF Iceberg Freestanding PoH': 'Em cima de um iceberg (adulto)',
  'ZF Bottom Freestanding PoH': 'No fundo da fonte (adulto, Botas de Ferro)',
  'LH Child Fishing': 'Prêmio da pescaria (criança)',
  'LH Lab Dive': 'Mergulho no laboratório (Escama de Ouro)',
  'LH Freestanding PoH': 'No alto do laboratório (feijão mágico)',
  'GV Crate Freestanding PoH': 'No caixote embaixo da cachoeira',
  'GV Waterfall Freestanding PoH': 'Atrás da cachoeira',
  'GF Chest': 'No baú no telhado da fortaleza',
  'GF HBA 1000 Points': '1.000 pontos no arco e flecha a cavalo',
  'Colossus Freestanding PoH': 'Em cima de uma rocha (feijão mágico)',
  'Ice Cavern Freestanding PoH': 'Na sala do bloco de gelo',
};
const MUSICAS = {
  'Zeldas Lullaby': ['Canção de Ninar de Zelda', 'Ensinada por Impa no pátio do castelo, depois de falar com Zelda.'],
  'Eponas Song': ['Canção de Epona', 'Ensinada por Malon no Rancho Lon Lon (criança).'],
  'Sarias Song': ['Canção de Saria', 'Ensinada por Saria no Prado Sagrado da Floresta.'],
  'Suns Song': ['Canção do Sol', 'Lida na parede do Túmulo da Família Real, no cemitério.'],
  'Song of Time': ['Canção do Tempo', 'Ensinada por Zelda junto com a Ocarina do Tempo (precisa das três Pedras Espirituais).'],
  'Song of Storms': ['Canção das Tempestades', 'Aprendida com o homem do moinho de Kakariko (adulto).'],
  'Minuet of Forest': ['Minueto da Floresta', 'Ensinado por Sheik no Prado Sagrado da Floresta (adulto).'],
  'Bolero of Fire': ['Bolero do Fogo', 'Ensinado por Sheik na entrada da cratera (adulto).'],
  'Serenade of Water': ['Serenata da Água', 'Ensinada por Sheik no fim da Caverna de Gelo (adulto).'],
  'Requiem of Spirit': ['Réquiem do Espírito', 'Ensinado por Sheik no Colosso do Deserto (adulto).'],
  'Nocturne of Shadow': ['Noturno das Sombras', 'Ensinado por Sheik em Kakariko (adulto).'],
  'Prelude of Light': ['Prelúdio da Luz', 'Ensinado por Sheik no Templo do Tempo (adulto, depois do Templo da Floresta).'],
};
const FADAS = {
  'HC Great Fairy Reward': ['Grande Fada do Castelo', 'Fogo de Din', 'Atrás do castelo, numa entrada bloqueada por pedras (criança).'],
  'DMT Great Fairy Reward': ['Grande Fada da Montanha da Morte', 'Barra de magia', 'No alto da trilha, atrás de uma parede que explode.'],
  'DMC Great Fairy Reward': ['Grande Fada da Cratera', 'Magia dobrada', 'Na cratera, atrás de uma parede quebrada com o martelo (adulto).'],
  'ZF Great Fairy Reward': ['Grande Fada da Fonte Zora', 'Vento de Farore', 'Na Fonte Zora, atrás de uma parede que explode.'],
  'Colossus Great Fairy Reward': ['Grande Fada do Colosso', 'Amor de Nayru', 'No Colosso do Deserto, atrás de uma parede que explode.'],
  'OGC Great Fairy Reward': ['Grande Fada do Castelo de Ganon', 'Defesa dobrada', 'Perto do Castelo de Ganon, atrás de uma pedra levantada com as luvas douradas (adulto).'],
};
const GARRAFAS = {
  'Kak Anju as Child': ['Garrafa da Anju', 'Junte as galinhas de Anju em Kakariko (criança).'],
  'LLR Talons Chickens': ['Garrafa com leite', 'Jogo das galinhas de Talon no Rancho Lon Lon (criança).'],
  'LH Underwater Item': ['Carta de Ruto (garrafa)', 'No fundo do Lago Hylia (criança, com a Escama de Prata).'],
  'Market 10 Big Poes': ['Garrafa do caçador de Poes', 'Entregue 10 Grandes Poes ao vendedor de Poes, perto do mercado (adulto).'],
};
const CHEFES = {
  'Deku Tree Queen Gohma Heart': 'Rainha Gohma', 'Dodongos Cavern King Dodongo Heart': 'Rei Dodongo',
  'Jabu Jabus Belly Barinade Heart': 'Barinade', 'Forest Temple Phantom Ganon Heart': 'Ganon Fantasma',
  'Fire Temple Volvagia Heart': 'Volvagia', 'Water Temple Morpha Heart': 'Morpha',
  'Shadow Temple Bongo Bongo Heart': 'Bongo Bongo', 'Spirit Temple Twinrova Heart': 'Twinrova',
};

// ---------- posição: espiral em volta do centro da região ----------
const usados = {};
function pos(reg) {
  const r = R[reg];
  if (!r) throw new Error('região sem posição: ' + reg);
  const i = (usados[reg] = (usados[reg] || 0) + 1);
  const ang = i * 2.39996, raio = 16 + 11 * Math.sqrt(i);
  return [Math.round(r.x + Math.cos(ang) * raio), Math.round(r.y + Math.sin(ang) * raio)];
}
const ptReg = (reg) => R[reg].pt;
function falta(mapa, nomes) {
  const sem = nomes.filter((n) => !mapa[n]);
  if (sem.length) throw new Error('sem tradução: ' + sem.join(', '));
}

// ---------- monta as categorias ----------
const gs = normal.filter((l) => l.item === 'Gold Skulltula Token');
// "Piece of Heart (Out of Logic)" é um pedaço que o jogo normal não deixa pegar: fica de fora
const poh = normal.filter((l) => /^Piece of Heart( \(Treasure Chest Game\))?$/.test(l.item));
const hc = normal.filter((l) => l.item === 'Heart Container');
const songs = normal.filter((l) => l.tipo === 'Song');
const fadas = normal.filter((l) => l.cats.includes('Great Fairies'));
const garrafas = normal.filter((l) => GARRAFAS[l.nome]);
falta(GS, gs.map((l) => l.nome)); falta(POH, poh.map((l) => l.nome));
falta(MUSICAS, songs.map((l) => l.item)); falta(FADAS, fadas.map((l) => l.nome)); falta(CHEFES, hc.map((l) => l.nome));
const conta = { gs: gs.length, poh: poh.length, hc: hc.length, songs: songs.length, fadas: fadas.length, garrafas: garrafas.length };
const ESPERADO = { gs: 100, poh: 36, hc: 8, songs: 12, fadas: 6, garrafas: 4 };
for (const k of Object.keys(ESPERADO)) if (conta[k] !== ESPERADO[k]) throw new Error(`${k}: ${conta[k]} (esperado ${ESPERADO[k]})`);

const FONTE = { name: 'OoT Randomizer (MIT) — lista de locais', url: 'https://github.com/OoTRandomizer/OoT-Randomizer/blob/Dev/LocationList.py' };
const WIKI = { name: 'Zelda Wiki (totais)', url: 'https://zeldawiki.wiki/wiki/Piece_of_Heart' };
const ehMasmorra = (reg) => R[reg].tipo === 'masmorra';

const cat = (id, name, icon, color, items, extra = {}) => ({ id, name, icon, color, trust: 'lista', sources: [FONTE, WIKI], items, ...extra });
const NOTA_POS = 'O ponto mostra a região; a descrição diz onde procurar dentro dela.';

const itensGs = gs.map((l) => {
  const reg = regiao(l);
  const extra = { en: l.nome };
  if (/Bean Patch/.test(l.nome)) extra.req = 'Quando criança, solte insetos (de uma garrafa) no canteiro de terra fofa para a Skulltula aparecer.';
  const onde = GS[l.nome];
  const curto = onde.replace(/ \([^)]*\)$/, '');
  const obs = (onde.match(/\(([^)]*)\)$/) || [])[1];
  return [`${ptReg(reg)}: ${curto}`, ...pos(reg), `Skulltula Dourada ${ehMasmorra(reg) ? 'dentro da masmorra' : 'na região'} ${ptReg(reg)}.${obs ? ` Observação: ${obs}.` : ''}`, extra];
});
const itensPoh = poh.map((l) => [`${ptReg(regiao(l))}: ${POH[l.nome]}`, ...pos(regiao(l)), `Pedaço de Coração na região ${ptReg(regiao(l))}.`, { en: l.nome }]);
const itensHc = hc.map((l) => [`Recipiente de Coração — ${CHEFES[l.nome]}`, ...pos(regiao(l)), `Derrote ${CHEFES[l.nome]}, o chefe do(a) ${ptReg(regiao(l))}.`, { en: l.nome }]);
const itensSongs = songs.map((l) => [MUSICAS[l.item][0], ...pos(regiao(l)), MUSICAS[l.item][1], { en: l.item.replace(/s /, "'s ").replace('Zeldas', "Zelda's") }]);
const itensFadas = fadas.map((l) => { const f = FADAS[l.nome]; return [f[0], ...pos(regiao(l)), `Presente: ${f[1]}. ${f[2]} Toque a Canção de Ninar de Zelda na fonte.`, { en: l.nome }]; });
const itensGarrafas = garrafas.map((l) => { const g = GARRAFAS[l.nome]; return [g[0], ...pos(regiao(l)), g[1], { en: l.nome }]; });
const regioes = Object.entries(R).filter(([, r]) => r.tipo !== 'masmorra').map(([en, r]) => [r.pt, r.x, r.y, '', { en }]);
const masmorras = Object.entries(R).filter(([, r]) => r.tipo === 'masmorra').map(([en, r]) => [r.pt, r.x, r.y, '', { en }]);

const groups = [
  { id: 'colecionaveis', name: 'Colecionáveis', icon: '⭐', categories: [
    cat('skulltulas', 'Skulltulas Douradas', '🕷️', '#3b2f12', itensGs, { iconImg: 'imagens/zelda/skulltula.png',
      req: 'Fora das masmorras, a maioria só aparece à noite. Algumas pedem o Gancho, bombas ou o Bumerangue para pegar o símbolo.',
      desc: 'São 100 no total. Com 10, 20, 30, 40, 50 e 100 símbolos, a família amaldiçoada da Casa das Skulltulas, em Kakariko, dá um prêmio.', note: NOTA_POS }),
    cat('coracoes', 'Pedaços de Coração', '❤️', '#4a1414', itensPoh, { iconImg: 'imagens/zelda/pedaco-coracao.png', desc: 'São 36: a cada 4 pedaços, Link ganha um coração a mais.', note: NOTA_POS }),
    cat('recipientes', 'Recipientes de Coração', '💗', '#3a1020', itensHc, { iconImg: 'imagens/zelda/chefe.png', desc: 'Um por chefe de masmorra, 8 no total.', note: NOTA_POS }),
  ]},
  { id: 'musica', name: 'Músicas e magia', icon: '🎵', categories: [
    cat('musicas', 'Músicas da ocarina', '🎵', '#10283f', itensSongs, { iconImg: 'imagens/zelda/ocarina.png', desc: 'As 12 músicas que Link aprende na ocarina.', note: NOTA_POS }),
    cat('fadas', 'Grandes Fadas', '🧚', '#2a1640', itensFadas, { iconImg: 'imagens/zelda/grande-fada.png', desc: '6 fontes de Grandes Fadas que dão magias e melhorias.', note: NOTA_POS }),
    cat('garrafas', 'Garrafas', '🍶', '#123330', itensGarrafas, { iconImg: 'imagens/zelda/garrafa.png', desc: 'As 4 garrafas do jogo.', note: NOTA_POS }),
  ]},
  { id: 'lugares', name: 'Lugares', icon: '🗺️', categories: [
    cat('regioes', 'Regiões', '📍', '#cfc6a8', regioes, { desc: 'As regiões de Hyrule.' }),
    cat('masmorras', 'Masmorras', '🏰', '#2a2238', masmorras, { iconImg: 'imagens/zelda/masmorra.png', desc: 'Templos, cavernas e outras masmorras.' }),
  ]},
];

const game = {
  id: 'zelda', name: 'Zelda: Ocarina of Time', short: 'ZELDA',
  image: 'mapas/zelda-hyrule-oficial.jpg', width: CFG.largura, height: CFG.altura, maxZoom: 2,
  accent: '#2f9e5b', accent2: '#e8c547', sea: '#c9a35a',
  styles: [{ id: 'padrao', name: 'Ilustrado' }],
  credit: 'Lista: <a href="https://github.com/OoTRandomizer/OoT-Randomizer" target="_blank" rel="noopener">OoT Randomizer</a> (MIT) · totais conferidos na <a href="https://zeldawiki.wiki" target="_blank" rel="noopener">Zelda Wiki</a> · mapa e ícones: Ocarina of Time (Switch 2), via Zelda Wiki · © Nintendo',
  notice: 'Mapa oficial de Hyrule do remake. Cada ponto mostra a <b>região</b> do item, e a descrição diz onde procurar dentro dela. Lista conferida com o jogo original; o remake mantém o mesmo mapa.',
  groups,
};

const saida = path.join(RAIZ, 'dados', 'zelda.js');
fs.writeFileSync(saida, `/* Gerado por ferramentas/gerar-zelda.js — não edite à mão. */\nwindow.GAMES = window.GAMES || {};\nwindow.GAMES.zelda = ${JSON.stringify(game)};\n`);
const total = groups.reduce((s, g) => s + g.categories.reduce((t, c) => t + c.items.length, 0), 0);
console.log('zelda:', JSON.stringify(conta), 'total', total);
