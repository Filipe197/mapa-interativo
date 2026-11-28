/* Portal — código comum das páginas fora do mapa (início, checklists, fichas, GTA 6).
   O progresso é o MESMO do mapa: fica no navegador, nas chaves "mapa:<jogo>:found". */
(function () {
  'use strict';

  // Vercel Web Analytics: conta visitas sem cookies. Só no site publicado.
  if (location.protocol === 'https:' && !/^(localhost|127\.)/.test(location.hostname)) {
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    const s = document.createElement('script');
    s.defer = true; s.src = '/_vercel/insights/script.js';
    document.head.appendChild(s);
  }

  const PREFIX = 'mapa:';
  const store = {
    get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n).toLocaleString('pt-BR');
  const pct = (d, t) => (t ? Math.round((d / t) * 100) : 0);
  const safeUrl = (u) => (/^(https:\/\/|imagens\/|mapas\/)/.test(String(u || '')) ? String(u) : '');

  // Mesma preparação dos dados que o mapa faz (app.js → normalize): os ids precisam ser idênticos.
  function normalize(g) {
    if (g._ready) return g;
    g.groups.forEach((group) => group.categories.forEach((cat) => {
      cat.items = cat.items.map((it, i) => Array.isArray(it)
        ? { id: `${cat.id}-${i + 1}`, name: it[0], x: it[1], y: it[2], desc: it[3] || '', ...(it[4] || {}) }
        : { id: it.id || `${cat.id}-${i + 1}`, ...it });
    }));
    g._hasNc = g.groups.some((gr) => gr.categories.some((c) => c.items.some((it) => it.nc)));
    g._hasEra = g.groups.some((gr) => gr.categories.some((c) => c.items.some((it) => it.ep)));
    g._ready = true;
    return g;
  }
  // Itens contados no progresso, com os mesmos filtros do mapa ("Incluir sem prova" e época do RDR2).
  function itensDe(g, cat) {
    const semProva = store.get(PREFIX + 'semProva2', true);
    const era = g._hasEra ? store.get(`${PREFIX}${g.id}:epoca`, 'todos') : 'todos';
    let base = semProva ? cat.items : cat.items.filter((it) => !it.nc);
    if (era !== 'todos') base = base.filter((it) => (era === 'epilogo') === !!it.ep);
    return base;
  }
  const encontrados = (gid) => new Set(store.get(`${PREFIX}${gid}:found`, []));
  function marcar(gid, id, on) {
    const s = encontrados(gid);
    on ? s.add(id) : s.delete(id);
    store.set(`${PREFIX}${gid}:found`, [...s]);
  }
  function progressoJogo(g) {
    normalize(g);
    const f = encontrados(g.id);
    let total = 0, feitos = 0;
    g.groups.forEach((gr) => gr.categories.forEach((c) => itensDe(g, c).forEach((it) => { total++; if (f.has(it.id)) feitos++; })));
    return { total, feitos };
  }
  const linkMapa = (gid, itemId) => `mapa.html#${encodeURIComponent(gid)}${itemId ? '/' + encodeURIComponent(itemId) : ''}`;

  // ---------- cabeçalho comum ----------
  const MENU = [
    ['inicio', './', 'Início'],
    ['mapas', 'mapa.html', 'Mapas'],
    ['checklist', 'checklist.html', 'Checklists'],
    ['fichas', 'fichas.html', 'Fichas GTA VI'],
    ['animais', 'animais.html', 'Animais'],
    ['gta6', 'gta6.html', 'Tudo sobre GTA VI'],
    ['blog', 'mapa.html#blog', 'Blog'],
  ];
  function cabecalho(ativo) {
    const h = document.createElement('header');
    h.className = 'p-top';
    h.innerHTML = `<a class="p-brand" href="./">MAPA<span>INTERATIVO</span></a>
      <nav class="p-nav" aria-label="Seções">${MENU.map(([id, href, txt]) =>
        `<a href="${href}"${id === ativo ? ' class="on" aria-current="page"' : ''}>${txt}</a>`).join('')}</nav>`;
    document.body.prepend(h);
    h.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  function rodape() {
    const f = document.createElement('footer');
    f.className = 'p-foot';
    f.innerHTML = `Dados do GTA VI: <a href="https://github.com/fbritoferreira/gta6" target="_blank" rel="noopener">Open GTA 6 Map</a>
      (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>) ·
      RDR2: <a href="https://github.com/jeanropke/RDOMap" target="_blank" rel="noopener">RDOMap</a> ·
      Zelda: <a href="https://github.com/OoTRandomizer/OoT-Randomizer" target="_blank" rel="noopener">OoT Randomizer</a> (MIT).
      Nomes, artes e marcas dos jogos pertencem a Rockstar Games e Nintendo. Site de fã, sem vínculo com elas.`;
    document.body.appendChild(f);
  }

  window.Portal = { PREFIX, store, esc, num, pct, safeUrl, normalize, itensDe, encontrados, marcar, progressoJogo, linkMapa, cabecalho, rodape };
})();
