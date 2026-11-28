// Posts automáticos do blog ("Novidades no mapa").
// Compara os locais de cada jogo com a última foto guardada em ferramentas/novidades-estado.json.
// Se entraram pelo menos MINIMO locais novos, escreve um post em dados/blog-auto.js.
// Roda no fim de ferramentas/atualizar.ps1, depois dos geradores.
// Uso manual: node ferramentas/gerar-novidades.js
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const ESTADO = path.join(__dirname, 'novidades-estado.json');
const SAIDA = path.join(RAIZ, 'dados', 'blog-auto.js');
const MINIMO = 10;      // menos que isso não vira post
const MAX_POSTS = 12;   // guarda só os mais recentes

global.window = {};
require(path.join(RAIZ, 'dados', 'gta6.js'));
require(path.join(RAIZ, 'dados', 'rdr2.js'));
const GAMES = window.GAMES;

const JOGOS = {
  gta6: { nome: 'GTA VI', capa: 'imagens/blog/gta6-comunidade.jpg', fonte: { nome: 'Open GTA 6 Map (CC BY 4.0)', url: 'https://github.com/fbritoferreira/gta6' } },
  rdr2: { nome: 'Red Dead Redemption 2', capa: 'imagens/blog/rdr2-1899.jpg', fonte: { nome: 'RDOMap (Unlicense)', url: 'https://github.com/jeanropke/RDOMap' } },
};

// chave estável de um local: categoria + posição (o nome pode mudar com a tradução)
const chave = (cat, it) => `${cat.id}|${Math.round(it[1])}|${Math.round(it[2])}`;

function foto(g) {
  const out = {};
  for (const gr of g.groups) for (const c of gr.categories) for (const it of c.items) out[chave(c, it)] = 1;
  return out;
}

function lerPosts() {
  if (!fs.existsSync(SAIDA)) return [];
  const w = {}; new Function('window', fs.readFileSync(SAIDA, 'utf8'))(w);
  return Array.isArray(w.BLOG_AUTO) ? w.BLOG_AUTO : [];
}

const hoje = new Date();
const data = hoje.toISOString().slice(0, 10);
const dataBR = `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;
const estado = fs.existsSync(ESTADO) ? JSON.parse(fs.readFileSync(ESTADO, 'utf8').replace(/^﻿/, '')) : {};
let posts = lerPosts();
let criados = 0;

for (const [id, info] of Object.entries(JOGOS)) {
  const g = GAMES[id];
  const atual = foto(g);
  const antes = estado[id];
  estado[id] = atual;
  if (!antes) { console.log(`${id}: primeira foto guardada (${Object.keys(atual).length} locais), sem post.`); continue; }

  // locais novos por categoria
  const porCat = [];
  let total = 0;
  for (const gr of g.groups) for (const c of gr.categories) {
    const novos = c.items.filter((it) => !antes[chave(c, it)]);
    if (novos.length) { porCat.push({ c, n: novos.length, ex: novos.slice(0, 3).map((it) => it[0]) }); total += novos.length; }
  }
  const removidos = Object.keys(antes).filter((k) => !atual[k]).length;
  console.log(`${id}: ${total} locais novos, ${removidos} removidos.`);
  if (total < MINIMO) continue;

  porCat.sort((a, b) => b.n - a.n);
  const top = porCat.slice(0, 8);
  const idPost = `novidades-${id}-${data.replace(/-/g, '')}`;
  posts = posts.filter((p) => p.id !== idPost); // rodou duas vezes no mesmo dia: substitui
  const fmt = (n) => n.toLocaleString('pt-BR');
  posts.unshift({
    id: idPost, jogo: id, capa: info.capa, data, auto: true,
    titulo: `Novidades no mapa do ${info.nome}: ${fmt(total)} locais novos`,
    resumo: `A atualização de ${dataBR} trouxe ${fmt(total)} locais novos ao mapa${removidos ? ` e tirou ${fmt(removidos)} que ${removidos === 1 ? 'saiu' : 'saíram'} da fonte` : ''}.`,
    blocos: [
      { p: `Este post foi gerado automaticamente pela atualização diária do site, que compara os dados de hoje com os da última atualização. Os locais vêm de ${info.fonte.nome.replace(/ \(.*\)$/, '')}.` },
      { h: 'Onde entraram os locais novos' },
      { lista: top.map(({ c, n, ex }) => `${c.icon || ''} ${c.name}: ${fmt(n)} ${n === 1 ? 'local novo' : 'locais novos'}${ex.length ? ` (ex.: ${ex.join(', ')})` : ''}`.trim()) },
      ...(porCat.length > top.length ? [{ p: `E mais ${porCat.length - top.length} outras categorias com novidades.` }] : []),
      ...(removidos ? [{ p: `${fmt(removidos)} ${removidos === 1 ? 'local saiu' : 'locais saíram'} da fonte (por exemplo, registros duplicados ou corrigidos) e também ${removidos === 1 ? 'saiu' : 'saíram'} do mapa.` }] : []),
      ...(id === 'gta6' ? [{ p: 'Locais novos sem captura de tela ou fonte aparecem com a etiqueta “não confirmado”.' }] : []),
      { ver: { cat: top[0].c.id }, rotulo: `Ver ${top[0].c.name} no mapa` },
    ],
    fontes: [info.fonte],
  });
  criados++;
}

posts = posts.slice(0, MAX_POSTS);
fs.writeFileSync(SAIDA, `/* Gerado por ferramentas/gerar-novidades.js — não edite à mão. */\nwindow.BLOG_AUTO = ${JSON.stringify(posts, null, 1)};\n`);
fs.writeFileSync(ESTADO, JSON.stringify(estado));
console.log(`posts automáticos: ${criados} novo(s), ${posts.length} no total.`);
