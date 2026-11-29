/* Mapa Interativo — lógica principal.
   Cada jogo é registrado em dados/*.js via window.GAMES[id] = {...}.
   Coordenadas dos itens: x da esquerda, y do topo, na escala indicada pelo jogo (tiles.coordZoom). */
(function () {
  'use strict';

  const GAMES = window.GAMES || {};
  const $ = (id) => document.getElementById(id);

  // ---------- armazenamento local (progresso, filtros, anotações, locais próprios) ----------
  const PREFIX = 'mapa:';
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem armazenamento */ }
    },
  };

  // ---------- estado ----------
  let game = null;          // jogo atual
  let found = new Set();    // ids encontrados
  let hidden = new Set();   // ids de categorias ocultas
  let custom = [];          // locais adicionados pelo usuário
  let notes = {};           // anotações: id -> texto
  let openCats = new Set();
  const shownCount = new Map(); // catId -> quantos itens da lista já foram exibidos
  let query = '';
  let editing = false;
  let nearMode = false;
  let pendingPoint = null;
  let searchTimer;
  let trustFilter = store.get(PREFIX + 'confianca', 'todos');
  let era = 'todos'; // camada de época do jogo atual (salva por jogo)
  let includeNc = store.get(PREFIX + 'semProva2', true); // registros sem prova ("não confirmados"): ligados por padrão
  let filtroExtra = null; // filtro de outro módulo (ex.: sessao.js mostra só os itens da sessão)

  const TRUST = {
    verificado: { rank: 3, icon: '✔✔', label: 'Verificado', help: 'Duas fontes independentes concordam na posição/existência.' },
    jogo: { rank: 2, icon: '✔', label: 'Dado do jogo', help: 'Extraído dos arquivos do jogo (fonte única).' },
    comunidade: { rank: 1, icon: '📷', label: 'Comunidade com prova', help: 'Registrado pela comunidade com captura de tela do jogo ou fonte citada.' },
    lista: { rank: 2, icon: '📋', label: 'Lista do jogo · posição por região', help: 'O item existe no jogo (lista completa conferida), mas o ponto marca só a região, não o lugar exato.' },
  };
  const TRUST_MIN = { todos: 0, jogo: 2, verificado: 3 };

  const markers = new Map(); // itemId -> marker
  let catIndex = new Map();  // catId -> {cat, group}

  // ---------- mapa ----------
  const map = L.map('map', {
    crs: L.CRS.Simple, minZoom: -6, maxZoom: 10,
    zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 90,
    attributionControl: false, zoomControl: false,
  });
  L.control.zoom({ position: 'topright' }).addTo(map);
  let overlay = null;

  // Desempenho do zoom: sem a animação de abrir/fechar grupos (com centenas de pinos ela travava o zoom)
  // e agrupando mais quando o mapa está afastado, para ter menos pinos desenhados de uma vez.
  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false, spiderfyOnMaxZoom: true, animate: false,
    maxClusterRadius: (z) => { const max = map.getMaxZoom(); return z >= max - 1 ? 40 : z >= max - 3 ? 52 : 64; },
    iconCreateFunction: (c) => L.divIcon({ html: `<div class="cluster">${c.getChildCount()}</div>`, className: '', iconSize: [40, 40] }),
  });
  const districtLayer = L.layerGroup();
  const routeLayer = L.layerGroup().addTo(map);
  const nearLayer = L.layerGroup().addTo(map);

  // Coordenadas dos itens <-> unidades do Leaflet (lat = -y).
  const unit = () => (game.tiles ? 2 ** game.tiles.coordZoom : 1);
  const toLatLng = (x, y) => L.latLng(-y / unit(), x / unit());
  const toXY = (ll) => ({ x: Math.round(ll.lng * unit()), y: Math.round(-ll.lat * unit()) });

  // ---------- utilidades ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const key = (k) => `${PREFIX}${game.id}:${k}`;
  // links vêm dos nossos arquivos de dados; aceita só http(s)
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u)) ? esc(u) : '');
  // imagens locais do próprio site (ex.: desenhos do compêndio do RDR2 em imagens/)
  const localImg = (u) => (/^imagens\/[\w./-]+$/.test(String(u)) ? esc(u) : '');
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'link'; } };
  const isMobile = () => window.innerWidth <= 760;
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* sem permissão */ }
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }

  function allItems(cat) {
    let base = includeNc ? cat.items : cat.items.filter((it) => !it.nc);
    // camadas de época (RDR2): "arthur" tira o que é só do epílogo; "epilogo" mostra só isso
    if (game._hasEra && era !== 'todos') base = base.filter((it) => (era === 'epilogo') === !!it.ep);
    return base.concat(custom.filter((c) => c.cat === cat.id));
  }
  function trustOk(cat) {
    return (TRUST[cat.trust]?.rank ?? 99) >= TRUST_MIN[trustFilter];
  }
  // Busca: procura no nome (português e inglês), no tipo (ex.: "Posto de gasolina"), na categoria, no grupo,
  // na região e nas anotações. Ignora acentos e maiúsculas; com várias palavras, todas precisam aparecer.
  function paraBusca(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  const SINONIMOS = { combustivel: 'gasolina', gasosa: 'gasolina', atm: 'caixa eletronico' };
  let buscaCache = { q: null, palavras: [] };
  function matches(item, cat) {
    if (!query) return true;
    if (buscaCache.q !== query) {
      buscaCache = { q: query, palavras: paraBusca(query).split(/\s+/).filter(Boolean).map((p) => SINONIMOS[p] || p) };
    }
    // texto fixo do item, calculado uma vez; as anotações mudam e entram à parte. Os locais da própria pessoa
    // (custom) podem ser renomeados e são salvos inteiros, então não guardam nada no objeto.
    const grupo = () => catIndex.get(cat.id)?.group?.name || '';
    const fixo = () => paraBusca([item.name, item.en, item.type, item.area, cat.name, grupo()].join(' '));
    const texto = item.custom ? fixo() : (item._busca ??= fixo());
    const nota = notes[item.id] ? paraBusca(notes[item.id]) : '';
    return buscaCache.palavras.every((p) => texto.includes(p) || nota.includes(p));
  }
  function isVisible(item, cat) {
    if (filtroExtra) return filtroExtra(item, cat); // sessão: mostra exatamente os itens dela
    if (hidden.has(cat.id)) return false;
    if (!item.custom && !trustOk(cat)) return false;
    if ($('hideFound').checked && found.has(item.id)) return false;
    return matches(item, cat);
  }

  // ---------- preparar dados do jogo ----------
  function normalize(g) {
    if (g._ready) return;
    g.groups.forEach((group) => group.categories.forEach((cat) => {
      cat.items = cat.items.map((it, i) => Array.isArray(it)
        ? { id: `${cat.id}-${i + 1}`, name: it[0], x: it[1], y: it[2], desc: it[3] || '', ...(it[4] || {}) }
        : { id: it.id || `${cat.id}-${i + 1}`, ...it });
    }));
    g._hasNc = g.groups.some((gr) => gr.categories.some((c) => c.items.some((it) => it.nc)));
    g._hasEra = g.groups.some((gr) => gr.categories.some((c) => c.items.some((it) => it.ep)));
    g._ready = true;
  }

  // ---------- trocar de jogo ----------
  function loadGame(id) {
    if (!GAMES[id]) return false;
    clearTimeout(searchTimer);
    map.stop();
    // encerra um zoom animado em andamento (API interna do Leaflet 1.9.4, copiado em vendor/)
    if (map._animatingZoom && map._onZoomTransitionEnd) map._onZoomTransitionEnd();
    map.closePopup();
    cluster.clearLayers();
    clearRoute(); clearNear();
    // o markercluster monta os níveis pelo zoom máximo do mapa quando é adicionado: sai e volta
    if (map.hasLayer(cluster)) map.removeLayer(cluster);
    game = GAMES[id];
    normalize(game);
    store.set(PREFIX + 'ultimoJogo', id);

    found = new Set(store.get(key('found'), []));
    hidden = new Set(store.get(key('hidden'), []));
    custom = store.get(key('custom'), []);
    notes = store.get(key('notas'), {});
    openCats = new Set();
    shownCount.clear();
    soloCat = null; beforeSolo = null;
    catIndex = new Map();
    game.groups.forEach((group) => group.categories.forEach((cat) => catIndex.set(cat.id, { cat, group })));
    // categorias novas marcadas como "hidden" nos dados começam ocultas (ex.: ervas, habitats)
    const seen = new Set(store.get(key('vistas'), []));
    catIndex.forEach(({ cat }) => { if (!seen.has(cat.id) && cat.hidden) hidden.add(cat.id); seen.add(cat.id); });
    store.set(key('vistas'), [...seen]);
    store.set(key('hidden'), [...hidden]);

    document.documentElement.style.setProperty('--accent', game.accent);
    document.documentElement.style.setProperty('--accent2', game.accent2);
    document.title = `${game.name} — Mapa Interativo`;
    $('gameTitle').textContent = `Mapa interativo de ${game.name}`;
    // aviso e crédito vêm dos nossos próprios arquivos de dados
    $('noticeText').innerHTML = game.notice || '';
    $('notice').hidden = !game.notice || store.get(key('avisoFechado'), false);
    if (mobileUI && !$('notice').hidden) { clearTimeout(window.__aviso); window.__aviso = setTimeout(() => { $('notice').hidden = true; }, 7000); }
    $('credit').innerHTML = game.credit || ''; // crédito das fontes (exigido pela CC BY 4.0)
    document.querySelectorAll('#gameTabs button').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
    $('districtsRow').hidden = !game.districts;
    $('ncRow').hidden = !game._hasNc;
    $('includeNc').checked = includeNc;
    era = game._hasEra ? store.get(key('epoca'), 'todos') : 'todos';
    $('eraRow').hidden = !game._hasEra;
    $('eraFilter').value = era;
    $('showDistricts').checked = store.get(key('distritos'), false);

    if (overlay) map.removeLayer(overlay);
    const w = game.width / unit(), h = game.height / unit();
    const bounds = L.latLngBounds([[-h, 0], [0, w]]);
    // Vindo de um jogo com mais zoom (ex.: GTA 6 ampliado), mudar o zoom máximo/mínimo e os limites faz o
    // Leaflet iniciar zooms/movimentos ANIMADOS, que terminavam depois do enquadramento e o desfaziam
    // (o Zelda abria ampliado num canto do mapa). Ordem segura: tirar os limites do jogo anterior, ajustar o
    // zoom sem animação antes de cada limite novo, enquadrar, e só então pôr os limites novos.
    const maxZ = game.maxZoom ?? 2;
    map.setMaxBounds(null);
    if (map.getZoom() > maxZ) map.setView(map.getCenter(), maxZ, { animate: false });
    map.setMinZoom(-6);
    map.setMaxZoom(maxZ);
    applyStyle(estiloSalvo(), bounds);
    updateMinZoom();
    vistaInicial(false);
    const pad = Math.max(w, h) * 0.25;
    map.setMaxBounds([[-h - pad, -pad], [pad, w + pad]]);
    if (!map.hasLayer(cluster)) map.addLayer(cluster);

    buildDistricts();
    buildMarkers();
    renderSidebar();
    if (!$('chatPanel').hidden) { chatRender(); iniciarExemplos(); if (mobileUI) setTab('ia'); }
    document.dispatchEvent(new CustomEvent('mapa:jogo', { detail: { id: game.id } }));
    return true;
  }

  // Zoom mínimo: o necessário para ver o mapa inteiro, menos meio nível de folga, arredondado para baixo
  // (o markercluster cria níveis só para zooms inteiros). Calculado pelo tamanho da janela, e não pelo
  // zoom atual: ler o zoom no meio de uma animação travava o "afastar" num nível alto.
  // área onde há itens (a terra), com uma pequena margem; calculada uma vez por jogo
  function contentBounds() {
    if (!game) return null;
    if (!game._content) {
      // usa os percentis 0,5% e 99,5%: pontos soltos longe da terra não esticam o enquadramento
      const xs = [], ys = [];
      game.groups.forEach((g) => g.categories.forEach((c) => c.items.forEach((it) => { xs.push(it.x); ys.push(it.y); })));
      if (!xs.length) return null;
      xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
      const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(f * (arr.length - 1))))];
      const x0 = q(xs, 0.005), x1 = q(xs, 0.995), y0 = q(ys, 0.005), y1 = q(ys, 0.995);
      const px = (x1 - x0) * 0.04, py = (y1 - y0) * 0.04;
      game._content = [x0 - px, y0 - py, x1 + px, y1 + py];
    }
    const [x0, y0, x1, y1] = game._content;
    return L.latLngBounds([toLatLng(x0, y1), toLatLng(x1, y0)]);
  }

  function updateMinZoom() {
    if (!game) return;
    const size = map.getSize();
    if (!size.x || !size.y) { map.setMinZoom(-6); return; }
    const all = contentBounds() || L.latLngBounds([[-game.height / unit(), 0], [0, game.width / unit()]]);
    const min = Math.floor(map.getBoundsZoom(all, false) - 0.5);
    if (map.getMinZoom() === min) return;
    // o markercluster monta os níveis pelo zoom mínimo/máximo quando é adicionado: sai e volta
    const had = map.hasLayer(cluster);
    if (had) map.removeLayer(cluster);
    // se o zoom atual ficou abaixo do novo mínimo, ajusta SEM animação: o setMinZoom do Leaflet agendaria um
    // zoom animado para o quadro seguinte, que desfazia qualquer enquadramento feito logo depois
    if (map.getZoom() < min) map.setView(map.getCenter(), min, { animate: false });
    map.setMinZoom(min);
    if (had) map.addLayer(cluster);
  }
  // Se a página abriu com a janela pequena (minimizada, aba em segundo plano, celular girando), o enquadramento
  // inicial era feito para aquele tamanho e o mapa ficava pequeno e fora do centro quando a janela voltava.
  // Enquanto a pessoa não mexer no mapa, a mudança de tamanho refaz a visão padrão.
  let vistaAuto = false;      // o mapa ainda está na visão padrão colocada pelo site
  let ajustandoVista = false; // movimentos feitos pelo próprio site, que não contam como "mexeu no mapa"
  // "mexeu no mapa" = interação de verdade (o Leaflet também se move sozinho, ex.: para dentro dos limites)
  const mexeu = () => { vistaAuto = false; };
  ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach((ev) => map.getContainer().addEventListener(ev, mexeu, { passive: true }));
  map.on('popupopen', mexeu);
  routeLayer.on('layeradd', mexeu);
  nearLayer.on('layeradd', mexeu);
  let timerResize = null;
  map.on('resize', () => {
    clearTimeout(timerResize);
    timerResize = setTimeout(() => {
      ajustandoVista = true;
      try { updateMinZoom(); if (vistaAuto) vistaInicial(false); } finally { ajustandoVista = false; }
    }, 80);
  });

  // Visão padrão do jogo: a área com itens inteira na tela. Usada ao abrir o jogo e pelo botão "mapa inteiro".
  function vistaInicial(animar) {
    if (!game) return;
    const antes = ajustandoVista;
    ajustandoVista = true;
    try { aplicarVista(animar); } finally { ajustandoVista = antes; }
    vistaAuto = true;
  }
  function aplicarVista(animar) {
    // encerra animações pendentes (ex.: mudança de zoom mínimo/máximo), senão o fim delas desfaz a visão.
    // Não usar map.stop(): ele chama setZoom() e pode começar OUTRO zoom animado (API interna do Leaflet 1.9.4).
    if (map._animatingZoom && map._onZoomTransitionEnd) map._onZoomTransitionEnd();
    if (map._panAnim) map._panAnim.stop();
    if (map._flyToFrame) L.Util.cancelAnimFrame(map._flyToFrame);
    const todo = contentBounds() || L.latLngBounds([[-game.height / unit(), 0], [0, game.width / unit()]]);
    let zoom = map.getBoundsZoom(todo, false);
    // celular em pé com mapa mais largo que alto: um nível a mais, senão a terra fica pequena demais
    const sz = map.getSize();
    const largura = (todo.getEast() - todo.getWest()) / (todo.getNorth() - todo.getSouth());
    if (mobileUI && contentBounds() && largura > 1.15 && sz.y > sz.x) zoom += 1;
    zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom));
    const centro = todo.getCenter();
    if (animar) { map.flyTo(centro, zoom, { duration: 0.6 }); return; }
    map.setView(centro, zoom, { animate: false });
    // Um zoom animado pedido logo antes (ex.: trocar de jogo no meio de um zoom) só começa no quadro seguinte
    // e não pode ser cancelado pela API do Leaflet: confere nos próximos quadros e refaz a visão se ela mudou.
    let quadros = 0;
    const conferir = () => {
      if (!vistaAuto || !game) return;
      // só o zoom é conferido: o centro pode mudar de propósito (o Leaflet empurra a visão para dentro dos limites)
      const fora = map._animatingZoom || Math.abs(map.getZoom() - zoom) > 0.01;
      if (fora) {
        if (map._animatingZoom && map._onZoomTransitionEnd) map._onZoomTransitionEnd();
        const antes = ajustandoVista; ajustandoVista = true;
        try { map.setView(centro, zoom, { animate: false }); } finally { ajustandoVista = antes; }
      }
      if (++quadros < 4) L.Util.requestAnimFrame(conferir);
    };
    L.Util.requestAnimFrame(conferir);
  }

  // botão "mapa inteiro" (como o de recentralizar dos apps de mapa): abaixo do + e −; no celular, no canto de baixo
  const BotaoMapaInteiro = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const box = L.DomUtil.create('div', 'leaflet-bar ctl-home');
      const a = L.DomUtil.create('a', '', box);
      a.href = '#';
      a.title = 'Ver o mapa inteiro';
      a.setAttribute('role', 'button');
      a.setAttribute('aria-label', 'Ver o mapa inteiro');
      a.innerHTML = icoSvg('focus-2');
      L.DomEvent.disableClickPropagation(box);
      L.DomEvent.on(a, 'click', (e) => { L.DomEvent.preventDefault(e); map.closePopup(); vistaInicial(true); });
      return box;
    },
  });
  new BotaoMapaInteiro().addTo(map);
  window.mapaInterativo = { map, cluster, vistaAuto: () => vistaAuto }; // para inspeção no console do navegador

  // Fundo do mapa desenhado como imagem (1 pixel da cor do mar/papel). O modo escuro automático de alguns
  // navegadores de celular escurece cores de fundo, mas não imagens; assim não aparece uma borda em volta do mapa.
  const bgCache = {};
  function setMapBackground(color) {
    const el = $('map');
    el.style.backgroundColor = color;
    if (!bgCache[color]) {
      const c = document.createElement('canvas'); c.width = c.height = 4;
      const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 4, 4);
      bgCache[color] = c.toDataURL('image/png');
    }
    el.style.backgroundImage = `url(${bgCache[color]})`;
    el.style.backgroundRepeat = 'repeat';
  }

  // ---------- estilo do mapa (tipos de mapa, como no Google Maps) ----------
  // Estilo ao abrir o jogo: o que a pessoa escolheu no seletor; se nunca escolheu, o padrão do jogo
  // (game.defaultStyle; no GTA 6, o Oficial).
  function estiloSalvo() {
    const salvo = store.get(key('estilo'), 'padrao');
    return store.get(key('estiloEscolhido'), false) ? salvo : (game.defaultStyle || salvo);
  }
  function currentStyles() {
    return game.styles || [{ id: 'padrao', name: 'Padrão' }];
  }
  function applyStyle(styleId, bounds) {
    const styles = currentStyles();
    const st = styles.find((s) => s.id === styleId) || styles[0];
    store.set(key('estilo'), st.id);
    bounds = bounds || L.latLngBounds([[-game.height / unit(), 0], [0, game.width / unit()]]);
    if (overlay) map.removeLayer(overlay);
    if (game.tiles) {
      overlay = L.tileLayer(st.url || game.tiles.url, {
        noWrap: true, bounds, tileSize: 256,
        updateWhenZooming: false, // não pede blocos novos no meio do zoom, só quando ele termina
        minNativeZoom: st.minNativeZoom ?? game.tiles.minNativeZoom, maxNativeZoom: st.maxNativeZoom ?? game.tiles.maxNativeZoom,
        minZoom: -6, maxZoom: game.maxZoom ?? game.tiles.maxNativeZoom + 1,
      });
    } else {
      overlay = L.imageOverlay(game.image, bounds);
    }
    overlay.addTo(map);
    overlay.bringToBack();
    const el = overlay.getContainer ? overlay.getContainer() : overlay.getElement();
    if (el) el.style.filter = st.filter || '';
    setMapBackground(st.sea || game.sea);
    document.body.classList.toggle('map-dark', st.dark ?? st.id !== 'padrao');
    if (comPainel()) {
      $('styleBtn').innerHTML = `${icoSvg('stack-2')}<span class="lbl"> ${esc(st.name)}</span>`;
      $('styleBtn').title = `Tipo de mapa: ${st.name}`;
    } else { // jogos sem o painel: o botão de antes, que alterna claro/escuro
      $('styleBtn').textContent = st.id === 'padrao' ? '🌙' : '☀️';
      $('styleBtn').title = `Estilo do mapa: ${st.name} (clique para trocar)`;
      abrirCamadas(false);
    }
    $('styleBtn').hidden = styles.length < 2;
    if (!$('camadas').hidden) montarCamadas();
  }

  // Painel "Tipo de mapa": miniaturas de cada mapa, como a caixa de camadas do Google Maps. A escolha vale por jogo.
  // Só aparece nos jogos cujos estilos têm miniatura (hoje, o GTA 6); nos outros o botão só alterna os estilos.
  const comPainel = () => currentStyles().some((s) => s.thumb);
  function proximoEstilo() {
    const styles = currentStyles();
    const i = styles.findIndex((s) => s.id === store.get(key('estilo'), 'padrao'));
    const next = styles[(i + 1) % styles.length];
    store.set(key('estiloEscolhido'), true);
    applyStyle(next.id);
    toast(`Mapa: ${next.name}`);
  }
  function montarCamadas() {
    const styles = currentStyles();
    const cur = store.get(key('estilo'), 'padrao');
    const st = styles.find((s) => s.id === cur) || styles[0];
    const cartao = (s) => `<button class="camada${s.id === st.id ? ' on' : ''}" data-estilo="${esc(s.id)}" aria-pressed="${s.id === st.id}">
        <span class="mini" style="background-color:${esc(s.sea || game.sea || '#222')}${s.thumb ? `;background-image:url('${esc(s.thumb)}')` : ''}"></span>
        <span class="nome">${esc(s.name)}</span></button>`;
    $('camadasGrade').innerHTML = styles.map(cartao).join('');
    $('camadasInfo').innerHTML = `<b>${esc(st.name)}</b>${st.desc ? ` — ${st.desc}` : ''}`;
  }
  function abrirCamadas(abrir) {
    const p = $('camadas');
    p.hidden = !abrir;
    $('styleBtn').setAttribute('aria-expanded', String(!!abrir));
    if (abrir) montarCamadas();
  }
  $('styleBtn').onclick = (e) => { e.stopPropagation(); if (comPainel()) abrirCamadas($('camadas').hidden); else proximoEstilo(); };
  $('camadasFechar').onclick = () => abrirCamadas(false);
  $('camadas').addEventListener('click', (e) => {
    const b = e.target.closest('.camada');
    if (!b) return;
    store.set(key('estiloEscolhido'), true);
    applyStyle(b.dataset.estilo);
    toast(`Mapa: ${(currentStyles().find((s) => s.id === b.dataset.estilo) || {}).name || ''}`);
  });
  document.addEventListener('click', (e) => {
    if (!$('camadas').hidden && !e.target.closest('#camadas, #styleBtn, [data-more="style"]')) abrirCamadas(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('camadas').hidden) abrirCamadas(false); });

  // ---------- distritos (GTA 6) ----------
  let districtStats = null;
  function inRing(x, y, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function districtOf(item) {
    if (!game.districts) return null;
    return game.districts.find((d) => d.rings.some((r) => inRing(item.x, item.y, r))) || null;
  }
  function buildDistricts() {
    districtLayer.clearLayers();
    districtStats = null;
    if (!game.districts) { map.removeLayer(districtLayer); return; }
    game.districts.forEach((d) => {
      const poly = L.polygon(d.rings.map((r) => [r.map(([x, y]) => toLatLng(x, y))]), {
        color: '#ffd23f', weight: 2.5, opacity: 0.9, dashArray: '8 6', fillColor: '#ffd23f', fillOpacity: 0.07,
      });
      poly.on('click', (e) => {
        if (editing || nearMode) return; // o clique segue para o mapa
        L.DomEvent.stopPropagation(e);
        L.popup({ maxWidth: 300 }).setLatLng(e.latlng).setContent(districtHtml(d)).openOn(map);
      });
      districtLayer.addLayer(poly);
      districtLayer.addLayer(L.marker(toLatLng(d.x, d.y), {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'district-label', html: `<span>${esc(d.name)}</span>`, iconSize: [140, 20], iconAnchor: [70, 10] }),
      }));
    });
    toggleDistricts();
  }
  function districtHtml(d) {
    if (!districtStats) {
      districtStats = new Map();
      catIndex.forEach(({ cat }) => allItems(cat).forEach((it) => {
        const dd = districtOf(it); if (!dd) return;
        const s = districtStats.get(dd.name) || { total: 0, done: 0, cats: new Map() };
        s.total++; if (found.has(it.id)) s.done++;
        const c = s.cats.get(cat.id) || { cat, total: 0, done: 0 };
        c.total++; if (found.has(it.id)) c.done++;
        s.cats.set(cat.id, c);
        districtStats.set(dd.name, s);
      }));
    }
    const s = districtStats.get(d.name) || { total: 0, done: 0, cats: new Map() };
    const rows = [...s.cats.values()].sort((a, b) => b.total - a.total).slice(0, 10)
      .map((c) => `<li><span>${txtIco(c.cat)} ${esc(c.cat.name)}</span><b>${c.done}/${c.total}</b></li>`).join('');
    return `<div class="pop-cat">🗺️ Distrito</div><div class="pop-title">${esc(d.name)}</div>
      <div class="pop-sub">${s.done} de ${s.total} locais encontrados</div>
      <ul class="district-list">${rows || '<li>Nenhum local registrado.</li>'}</ul>
      <div class="pop-trust">Contorno aproximado (Open GTA 6 Map).</div>`;
  }
  function toggleDistricts() {
    const on = !!game.districts && $('showDistricts').checked;
    if (on) districtLayer.addTo(map); else map.removeLayer(districtLayer);
  }
  $('showDistricts').onchange = () => { store.set(key('distritos'), $('showDistricts').checked); toggleDistricts(); };

  // ---------- marcadores ----------
  // Estilo "Neon Vice" (só GTA 6): ícones de traço (icones.js) brilhando na cor da categoria, no lugar dos emojis.
  // Chave: id da categoria/grupo nos dados; valor: nome do desenho em icones.js. O que não estiver aqui usa o emoji.
  const NEON = {
    gta6: {
      cats: {
        flamingo: 'feather', card: 'cards', waink: 'scan', magazine: 'books', playlist: 'playlist', package: 'package',
        meteorite: 'meteor', treasure: 'coins', bottle: 'bottle', bookswap: 'book-2', mural: 'palette', streetart: 'spray',
        vehicle: 'car', meditation: 'yoga', hoop: 'ball-basketball', stunt: 'motorbike', race: 'flag-3', drone: 'drone',
        range: 'target', arcade: 'device-gamepad-2', bridge: 'building-bridge-2', knife: 'blade', basejump: 'parachute',
        fishing: 'fish-hook', hunting: 'bow', event: 'alert-triangle', gang: 'skull', bank: 'building-bank', smash: 'diamond',
        store: 'building-store', fence: 'tools', safe: 'lock-dollar', towatm: 'credit-card', atm: 'cash', payday: 'cash', weapon: 'bomb',
        safehouse: 'home', shop: 'shopping-bag', food: 'glass-cocktail', transport: 'bus', civic: 'shield',
        leisure: 'building-carousel', building: 'building-skyscraper', other: 'map-pin',
        lootbox: 'box', scoop: 'container', watch: 'clock-hour-4', wyman: 'engine', easteregg: 'egg', carmeet: 'car-garage',
        kittylab: 'flask', helipad: 'helicopter-landing',
      },
      groups: { colecionaveis: 'star', atividades: 'target', crime: 'moneybag', locais: 'map-pin', outros: 'pin' },
      trust: { comunidade: 'camera' },
    },
  };
  // Categorias com a lista dividida em coleções. nome(item) diz a coleção; curto(item) é o nome mostrado dentro dela.
  const NOME_SERIE = {
    'Americas Next Top Hooker': "America's Next Top Hooker", 'Ed Comics': 'Ed Comics Universe', 'Jack Of Hearts': 'Jack of Hearts',
    'Legends Of Ratface': 'Legends of Ratface', Nine1nine: 'Nine1Nine', 'Vice City Club De Futbol': 'Vice City Club de Fútbol',
  };
  const SUBGRUPOS = {
    gta6: {
      card: {
        resto: 'Outras cartas',
        nome: (it) => {
          const m = /^Carta (.+)$/.exec(it.type || '');
          return !m || /^colecionável$/i.test(m[1]) ? 'Outras cartas' : (NOME_SERIE[m[1]] || m[1]);
        },
        curto: (it) => (it.name.includes(':') ? it.name.slice(it.name.indexOf(':') + 1).trim() : it.name),
      },
      // demais categorias: separadas pelo tipo do local quando há mais de um tipo (ex.: Lojas → Posto de gasolina, Lava-jato…)
      _tipo: { resto: 'Sem tipo', nome: (it) => it.type || 'Sem tipo', curto: (it) => it.name },
    },
  };
  function subgrupoDe(cat, items) {
    const regras = game && SUBGRUPOS[game.id];
    if (!regras) return null;
    if (regras[cat.id]) return regras[cat.id];
    return regras._tipo && new Set(items.map((it) => it.type || '')).size > 1 ? regras._tipo : null;
  }
  const openSubs = new Set(); // coleções abertas na lista ("card|Delights")

  const neon = () => (game && NEON[game.id]) || null;
  const temIco = (n) => !!(n && window.ICONES && window.ICONES[n]);
  const neonCat = (cat) => { const n = neon()?.cats[cat.id]; return temIco(n) ? n : null; };
  // ícone do grupo (barra da esquerda e estatísticas)
  const grpIco = (g) => { const n = neon()?.groups[g.id]; return temIco(n) ? `<span class="neo-g">${icoSvg(n)}</span>` : g.icon; };
  // ícone da categoria no meio de um texto
  const txtIco = (cat) => (neonCat(cat) ? `<span class="ico ico-txt">${catIco(cat)}</span>` : cat.icon);

  // fundo da caixinha do ícone: cor da categoria; no Neon Vice o próprio .neo desenha o fundo
  const icoBg = (cat) => (neonCat(cat) ? 'position:relative' : `background:${cat.color}`);
  // ícone da categoria: Neon Vice, ou imagem do próprio jogo (iconImg) quando existe, senão o emoji
  const catIco = (cat) => {
    const n = neonCat(cat);
    if (n) return `<span class="neo" style="--k:${cat.color}">${icoSvg(n)}</span>`;
    return cat.iconImg && localImg(cat.iconImg) ? `<img class="cat-img" src="${localImg(cat.iconImg)}" alt="">` : cat.icon;
  };
  function pinIcon(item, cat) {
    const n = neonCat(cat);
    const cls = ['pin', n ? 'neon' : '', found.has(item.id) ? 'found' : '', item.custom ? 'custom' : '', item.nc ? 'nc' : '', notes[item.id] ? 'noted' : ''].join(' ');
    return L.divIcon({
      html: n ? `<div class="${cls}" style="--k:${cat.color}"><span>${icoSvg(n)}</span></div>`
        : `<div class="${cls}" style="background:${cat.color}"><span>${catIco(cat)}</span></div>`,
      className: '', iconSize: [30, 30], iconAnchor: [15, 34], popupAnchor: [0, -32],
    });
  }

  function trustBadge(cat, long) {
    const t = TRUST[cat.trust];
    if (!t) return '';
    const n = neon()?.trust?.[cat.trust];
    const ic = temIco(n) ? icoSvg(n) : t.icon;
    return `<span class="trust trust-${cat.trust}${temIco(n) ? ' neo-t' : ''}" title="${esc(t.help)}">${long ? ic + ' ' + t.label : ic}</span>`;
  }

  function popupHtml(item, cat) {
    const isFound = found.has(item.id);
    const sub = [item.type, item.area].filter(Boolean).map(esc).join(' · ')
      + (item.en ? `<br><span class="pop-en">No jogo: ${esc(item.en)}</span>` : '');
    const links = (item.links || []).map(safeUrl).filter(Boolean);
    const sources = item.custom ? '' : (cat.sources || [])
      .map((s) => `<a href="${safeUrl(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(' + ');
    return `
      <div class="pop-cat"><span class="ico" style="${icoBg(cat)}">${catIco(cat)}</span>${esc(cat.name)}</div>
      <div class="pop-title">${esc(item.name)}</div>
      ${sub ? `<div class="pop-sub">${sub}</div>` : ''}
      ${item.img && safeUrl(item.img) ? `<a class="pop-img" href="${safeUrl(item.img)}" target="_blank" rel="noopener"><img src="${safeUrl(item.img)}" alt="Captura de tela do jogo" loading="lazy"></a>` : ''}
      ${!item.img && cat.img && localImg(cat.img) ? `<div class="pop-icon"><img src="${localImg(cat.img)}" alt=""></div>` : ''}
      ${item.img && localImg(item.img) ? `<div class="pop-sketch"><img src="${localImg(item.img)}" alt="Ilustração do compêndio do jogo" loading="lazy"></div>` : ''}
      ${cat.req || item.req ? `<div class="pop-req"><b>⚠ Antes de ir</b>${[cat.req, item.req].filter(Boolean).map((r) => `<p>${esc(r)}</p>`).join('')}</div>` : ''}
      ${item.desc || cat.desc ? `<p class="pop-desc">${esc(item.desc || cat.desc)}</p>` : ''}
      ${links.length ? `<div class="pop-links">Fonte: ${links.map((u) => `<a href="${u}" target="_blank" rel="noopener">${esc(hostOf(u))}</a>`).join(', ')}</div>` : ''}
      ${item.custom ? '<div class="pop-trust">📌 Adicionado por você</div>'
        : item.nc ? `<div class="pop-trust"><span class="trust trust-nc">⚠ Não confirmado</span> ${sources ? '· ' + sources : ''}<br><span>Registro da comunidade sem captura de tela nem fonte citada. Pode estar impreciso.</span></div>`
        : `<div class="pop-trust">${trustBadge(cat, true)} ${sources ? '· ' + sources : ''}${cat.note ? `<br><span>${esc(cat.note)}</span>` : ''}</div>`}
      <label class="pop-note">📝 Sua anotação
        <textarea data-note="${esc(item.id)}" rows="2" maxlength="500" placeholder="Ex.: precisa de corda, voltar à noite…">${esc(notes[item.id] || '')}</textarea>
      </label>
      <div class="pop-xy">X ${Math.round(item.x)} · Y ${Math.round(item.y)}</div>
      <div class="pop-btns">
        <button data-act="found" data-id="${esc(item.id)}" class="${isFound ? 'done' : ''}">${isFound ? '✓ Encontrado' : 'Marcar como encontrado'}</button>
        ${item.custom ? '' : `<button data-act="link" data-id="${esc(item.id)}" title="Copiar link deste local">🔗 Link</button>`}
        ${item.custom ? `<button data-act="delete" data-id="${esc(item.id)}">Excluir</button>` : ''}
      </div>
      ${item.custom ? '' : `<button class="pop-report" data-act="report" data-id="${esc(item.id)}">⚑ Reportar erro neste local</button>`}`;
  }

  function buildMarkers() {
    cluster.clearLayers();
    markers.clear();
    catIndex.forEach(({ cat }) => {
      allItems(cat).forEach((item) => {
        const m = L.marker(toLatLng(item.x, item.y), { icon: pinIcon(item, cat), title: item.name, riseOnHover: true });
        if (mobileUI) m.on('click', () => showDetail(m));
        else m.bindPopup(() => popupHtml(item, cat), { maxWidth: 320, minWidth: 250, autoPanPaddingTopLeft: [20, 110], autoPanPaddingBottomRight: [20, 50] });
        m._item = item; m._cat = cat;
        markers.set(item.id, m);
      });
    });
    refreshMarkers();
  }

  function refreshMarkers() {
    const visible = [];
    markers.forEach((m) => { if (isVisible(m._item, m._cat)) visible.push(m); });
    cluster.clearLayers();
    // addLayers() do markercluster não desenha quando sobra um único marcador; addLayer() funciona.
    if (visible.length === 1) {
      try { cluster.addLayer(visible[0]); } catch { cluster.clearLayers(); cluster.addLayers(visible); }
    } else cluster.addLayers(visible);
    setTimeout(sweepOrphanIcons, 400);
  }

  // Rede de segurança: remove ícones "órfãos" que ficam parados na tela quando uma animação do
  // markercluster é interrompida (o marcador sai do mapa, mas o elemento continua na camada de ícones).
  function sweepOrphanIcons() {
    const pane = map.getPane('markerPane');
    if (!pane || map._animatingZoom) return;
    const valid = new Set();
    map.eachLayer((l) => { if (l._icon) valid.add(l._icon); });
    [...pane.children].forEach((el) => { if (!valid.has(el)) el.remove(); });
  }
  map.on('zoomend moveend', () => setTimeout(sweepOrphanIcons, 400));
  cluster.on('animationend spiderfied unspiderfied', () => setTimeout(sweepOrphanIcons, 50));

  function updateMarkerIcon(id) {
    const m = markers.get(id);
    if (m) m.setIcon(pinIcon(m._item, m._cat));
  }

  // ---------- barra lateral ----------
  function renderSidebar() {
    const rail = $('rail');
    const groups = $('groups');
    rail.innerHTML = '';
    groups.innerHTML = '';
    let total = 0, done = 0, shown = 0, filteredOut = 0;
    catIndex.forEach(({ cat }) => allItems(cat).forEach((it) => { total++; if (found.has(it.id)) done++; }));

    game.groups.forEach((group) => {
      const cats = group.categories.filter((cat) => {
        if (!allItems(cat).length) return false; // ex.: só tem registros sem prova e o interruptor está desligado
        if (!trustOk(cat) && !custom.some((c) => c.cat === cat.id)) { filteredOut++; return false; }
        return !query || allItems(cat).some((it) => matches(it, cat));
      });
      if (!cats.length) return;

      const btn = document.createElement('button');
      btn.innerHTML = grpIco(group);
      btn.classList.toggle('neo-btn', !!btn.querySelector('.neo-g'));
      btn.title = group.name;
      btn.onclick = () => $(`g-${group.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      rail.appendChild(btn);

      const groupAllHidden = cats.every((c) => hidden.has(c.id));
      const sec = document.createElement('section');
      sec.id = `g-${group.id}`;
      sec.innerHTML = `<div class="group-head"><span class="title">${esc(group.name)}</span>
        <button class="eye ${groupAllHidden ? 'off' : ''}" title="Mostrar/ocultar grupo">👁</button></div>`;
      sec.querySelector('.eye').onclick = () => {
        soloCat = null; beforeSolo = null;
        cats.forEach((c) => (groupAllHidden ? hidden.delete(c.id) : hidden.add(c.id)));
        saveHidden();
      };

      cats.forEach((cat) => {
        const items = allItems(cat);
        const doneCount = items.filter((it) => found.has(it.id)).length;
        const list = items.filter((it) => matches(it, cat));
        shown += list.length;
        const isOpen = openCats.has(cat.id) || (query && list.length);
        const canRoute = items.length - doneCount >= 2;

        const el = document.createElement('div');
        el.className = `cat ${hidden.has(cat.id) ? 'off' : ''} ${isOpen ? 'open' : ''}`;
        el.innerHTML = `
          <div class="cat-row">
            <span class="ico" style="${icoBg(cat)}">${catIco(cat)}</span>
            <span class="name" title="${esc(cat.req ? cat.name + ' — ' + cat.req : cat.name)}">${esc(cat.name)}${cat.req ? ' <span class="req-tag">⚠</span>' : ''}</span>
            ${trustBadge(cat, false)}
            <span class="count">${doneCount}/${items.length}</span>
            <button class="solo-btn ${soloCat === cat.id ? 'on' : ''}" title="${soloCat === cat.id ? 'Voltar a mostrar as outras categorias' : 'Mostrar só esta categoria'}">SÓ</button>
            ${canRoute ? '<button class="route-btn" title="Traçar rota de coleta pelos que faltam">🧭</button>' : ''}
            <button class="eye ${hidden.has(cat.id) ? 'off' : ''}" title="Mostrar/ocultar no mapa">👁</button>
            <span class="chev">▼</span>
          </div>
          <div class="items"></div>`;
        const box = el.querySelector('.items');
        // a lista abre dentro da própria barra lateral (sem rolagem interna, que "prendia" a rolagem);
        // listas longas mostram 50 itens por vez
        const PAGE = 50;
        const row = (it, num = items.indexOf(it) + 1, rotulo = it.name) => `<div class="item ${found.has(it.id) ? 'found' : ''}" data-id="${esc(it.id)}">
              <span class="n">${num}</span>
              <span class="label" title="${esc(it.name)}">${esc(rotulo)}</span>
              ${notes[it.id] ? `<span class="note-tag" title="${esc(notes[it.id])}">📝</span>` : ''}
              ${it.custom ? '<span class="custom-tag">seu</span>' : ''}
              ${it.req ? `<span class="req-tag" title="${esc(it.req)}">⚠</span>` : ''}
              ${it.nc ? '<span class="nc-tag" title="Não confirmado: sem captura de tela nem fonte">?</span>' : ''}
              <input type="checkbox" ${found.has(it.id) ? 'checked' : ''} title="Encontrado">
            </div>`;
        // categorias divididas em coleções (ex.: cartas por série): cada coleção abre e fecha sozinha
        const sub = subgrupoDe(cat, items);
        const fillSub = () => {
          const grupos = new Map();
          for (const it of items) {
            const k = sub.nome(it);
            if (!grupos.has(k)) grupos.set(k, []);
            grupos.get(k).push(it);
          }
          const nomes = [...grupos.keys()].sort((a, b) => (a === sub.resto) - (b === sub.resto) || a.localeCompare(b, 'pt'));
          box.innerHTML = nomes.map((k) => {
            const todos = grupos.get(k);
            const vis = todos.filter((it) => list.includes(it));
            if (!vis.length) return '';
            const feitos = todos.filter((it) => found.has(it.id)).length;
            const chave = `${cat.id}|${k}`;
            const aberto = openSubs.has(chave) || !!query;
            const linhas = vis.map((it) => row(it, todos.indexOf(it) + 1, sub.curto(it))).join('');
            return `<details class="sub${feitos === todos.length ? ' done' : ''}" data-sub="${esc(chave)}"${aberto ? ' open' : ''}>
              <summary><span class="sub-name">${esc(k)}</span><span class="sub-count">${feitos}/${todos.length}</span></summary>${linhas}</details>`;
          }).join('') || '<div class="empty">Nenhum item.</div>';
          box.querySelectorAll('details.sub').forEach((d) => d.addEventListener('toggle', () => {
            d.open ? openSubs.add(d.dataset.sub) : openSubs.delete(d.dataset.sub);
          }));
          box.dataset.filled = '1';
        };
        const fill = sub ? fillSub : (count = Math.max(PAGE, shownCount.get(cat.id) || 0)) => {
          const n = Math.min(count, list.length);
          shownCount.set(cat.id, n);
          box.innerHTML = (list.slice(0, n).map((it) => row(it)).join('') || '<div class="empty">Nenhum item.</div>')
            + (n < list.length ? `<button class="more-btn">Mostrar mais ${Math.min(PAGE, list.length - n)} (faltam ${list.length - n})</button>` : '');
          box.querySelector('.more-btn')?.addEventListener('click', () => fill(n + PAGE));
          box.dataset.filled = '1';
        };
        if (isOpen) fill(); // listas grandes só são montadas quando abertas

        el.querySelector('.cat-row').onclick = (e) => {
          if (e.target.closest('.eye, .route-btn, .solo-btn')) return;
          openCats.has(cat.id) ? openCats.delete(cat.id) : openCats.add(cat.id);
          if (!box.dataset.filled) fill();
          el.classList.toggle('open');
        };
        el.querySelector('.cat-row .eye').onclick = () => {
          soloCat = null; beforeSolo = null;
          hidden.has(cat.id) ? hidden.delete(cat.id) : hidden.add(cat.id);
          saveHidden();
        };
        el.querySelector('.route-btn')?.addEventListener('click', () => buildRoute(cat));
        el.querySelector('.solo-btn').addEventListener('click', () => toggleSolo(cat));
        sec.appendChild(el);
      });
      groups.appendChild(sec);
    });

    if (!shown && query) groups.insertAdjacentHTML('afterbegin', '<div class="empty">Nada encontrado para essa busca.</div>');
    if (filteredOut) {
      groups.insertAdjacentHTML('beforeend', `<div class="empty filter-note">${filteredOut} categoria(s) escondida(s) pelo filtro de confiança.</div>`);
    }

    $('progressBar').style.width = total ? `${(done / total) * 100}%` : '0';
    $('progressLabel').textContent = `${done} / ${total} encontrados (${total ? Math.round((done / total) * 100) : 0}%)`;
  }

  // eventos da lista (delegados: a lista é recriada com frequência)
  $('groups').addEventListener('click', (e) => {
    const label = e.target.closest('.item .label');
    if (label) flyTo(label.parentElement.dataset.id);
  });
  $('groups').addEventListener('change', (e) => {
    if (e.target.matches('.item input')) toggleFound(e.target.closest('.item').dataset.id);
  });

  // "SÓ": mostra apenas uma categoria; clicar de novo restaura o que estava visível antes
  let soloCat = null;
  let beforeSolo = null;
  function toggleSolo(cat) {
    if (soloCat === cat.id) {
      hidden = new Set(beforeSolo || []);
      soloCat = null; beforeSolo = null;
    } else {
      if (!soloCat) beforeSolo = [...hidden];
      soloCat = cat.id;
      hidden = new Set([...catIndex.keys()].filter((id) => id !== cat.id));
      openCats.add(cat.id);
    }
    saveHidden();
  }

  function saveHidden() {
    store.set(key('hidden'), [...hidden]);
    refreshMarkers();
    renderSidebar();
  }

  function toggleFound(id) {
    found.has(id) ? found.delete(id) : found.add(id);
    store.set(key('found'), [...found]);
    districtStats = null;
    const m = markers.get(id);
    const wasOpen = m && m.isPopupOpen();
    updateMarkerIcon(id); // trocar o ícone fecha o balão; reabre com o conteúdo atualizado
    if (wasOpen) setTimeout(() => { if (cluster.hasLayer(m) && m._map) m.openPopup(); }, 0);
    if (m && detailId === id) showDetail(m, false);
    if ($('hideFound').checked) refreshMarkers();
    renderSidebar();
    if (route && route.ids.includes(id)) updateRoutePanel();
    document.dispatchEvent(new CustomEvent('mapa:found', { detail: { id, achado: found.has(id) } }));
  }

  function flyTo(id) {
    if (!markers.get(id) && !includeNc && [...catIndex.values()].some(({ cat }) => cat.items.some((it) => it.id === id && it.nc))) {
      setIncludeNc(true);
      toast('Este local é um registro não confirmado: “Incluir sem prova” foi ligado.');
    }
    if (!markers.get(id) && era !== 'todos' && [...catIndex.values()].some(({ cat }) => cat.items.some((it) => it.id === id))) {
      setEra('todos');
      toast('Este local é de outra época do jogo: o filtro de época voltou para “Jogo todo”.');
    }
    const m = markers.get(id);
    if (!m) return false;
    if (hidden.has(m._cat.id)) { hidden.delete(m._cat.id); saveHidden(); }
    if (!m._item.custom && !trustOk(m._cat)) { trustFilter = 'todos'; $('trustFilter').value = 'todos'; store.set(PREFIX + 'confianca', 'todos'); refreshMarkers(); renderSidebar(); }
    if (!cluster.hasLayer(m)) refreshMarkers();
    if (!cluster.hasLayer(m)) { query = ''; $('search').value = ''; refreshMarkers(); renderSidebar(); }
    if (mobileUI) closeSheets();
    const z = Math.max(map.getZoom(), map.getMaxZoom() - 1.5);
    // Sem animação: o flyTo afasta o zoom abaixo do mínimo no meio do voo e o markercluster quebra.
    map.setView(m.getLatLng(), z, { animate: false });
    if (cluster.hasLayer(m)) cluster.zoomToShowLayer(m, () => openItem(m));
    return true;
  }

  // ---------- link para um local (#jogo/id) ----------
  const itemLink = (id) => `${location.origin}${location.pathname}#${encodeURIComponent(game.id)}/${encodeURIComponent(id)}`;
  map.on('popupopen', (e) => {
    const el = e.popup.getElement();
    const img = el.querySelector('.pop-img img');
    if (img) {
      img.onload = () => e.popup.update();
      img.onerror = () => { img.closest('.pop-img').remove(); e.popup.update(); };
    }
    const src = e.popup._source;
    if (src && src._item && !src._item.custom) history.replaceState(null, '', `#${game.id}/${encodeURIComponent(src._item.id)}`);
  });
  map.on('popupclose', () => { if (location.hash.includes('/')) history.replaceState(null, '', `#${game.id}`); });

  function openFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h) return false;
    if (h === 'curiosidades' || h === 'blog' || h.startsWith('blog/')) {
      if (!game) { const f = store.get(PREFIX + 'ultimoJogo', null); loadGame(GAMES[f] ? f : Object.keys(GAMES)[0]); }
      openBlog(h.startsWith('blog/') ? h.slice(5) : null);
      return true;
    }
    const [g, ...rest] = h.split('/');
    const id = rest.join('/');
    if (GAMES[g] && (!game || game.id !== g)) loadGame(g);
    if (id && game && game.id === g) {
      if (!flyTo(id)) toast('Local do link não encontrado nesta versão dos dados.');
      return true;
    }
    return !!GAMES[g];
  }
  window.addEventListener('hashchange', () => openFromHash());

  // ---------- cliques e anotações dentro dos balões ----------
  // um único ouvinte em captura: o Leaflet recria o conteúdo do balão e impede que cliques subam até o mapa
  async function handleAct(ev) {
    const b = ev.target.closest('.leaflet-popup button[data-act], #detailSheet button[data-act]');
    if (!b) return;
    ev.stopPropagation();
    const id = b.dataset.id;
    if (b.dataset.act === 'found') toggleFound(id);
    if (b.dataset.act === 'delete' && confirm('Excluir este local?')) deleteCustom(id);
    if (b.dataset.act === 'link') toast((await copyText(itemLink(id))) ? 'Link copiado!' : itemLink(id));
    if (b.dataset.act === 'near-go') { clearNear(false); flyTo(id); }
    if (b.dataset.act === 'report') document.dispatchEvent(new CustomEvent('mapa:reportar', { detail: { id } }));
  }
  $('map').addEventListener('click', handleAct, true);
  $('detailSheet').addEventListener('click', handleAct);
  let noteTimer;
  const onNoteInput = (ev) => {
    const ta = ev.target.closest('textarea[data-note]');
    if (!ta) return;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => saveNote(ta.dataset.note, ta.value), 400);
  };
  $('map').addEventListener('input', onNoteInput);
  $('detailSheet').addEventListener('input', onNoteInput);
  function saveNote(id, text) {
    const had = !!notes[id];
    text = text.trim();
    if (text) notes[id] = text; else delete notes[id];
    store.set(key('notas'), notes);
    if (had !== !!text) {
      const m = markers.get(id);
      if (m && !m.isPopupOpen()) updateMarkerIcon(id);
      renderSidebar();
    }
  }
  map.on('popupclose', (e) => {
    const src = e.popup._source;
    if (src && src._item) {
      clearTimeout(noteTimer);
      const ta = e.popup.getElement()?.querySelector('textarea[data-note]');
      if (ta) saveNote(ta.dataset.note, ta.value);
      updateMarkerIcon(src._item.id);
    }
  });

  // ---------- perto daqui ----------
  function clearNear(resetMode = true) {
    nearLayer.clearLayers();
    $('nearPanel').hidden = true;
    if (resetMode) setNearMode(false);
  }
  function setNearMode(on) {
    nearMode = on;
    if (on) setEditing(false);
    document.querySelector('.map-wrap').classList.toggle('near-mode', on);
    $('nearBtn').classList.toggle('accent', on);
    if (!on && typeof setTab === 'function' && mobileUI) setTab('mapa');
  }
  const DIRS = ['↑ N', '↗ NE', '→ L', '↘ SE', '↓ S', '↙ SO', '← O', '↖ NO'];
  function showNear(latlng) {
    setNearMode(false);
    nearLayer.clearLayers();
    L.circleMarker(latlng, { radius: 9, color: '#fff', weight: 3, fillColor: game.accent, fillOpacity: 1 }).addTo(nearLayer);
    const p = toXY(latlng);
    const list = [];
    markers.forEach((m) => {
      if (!isVisible(m._item, m._cat) || found.has(m._item.id)) return;
      const dx = m._item.x - p.x, dy = m._item.y - p.y;
      list.push({ m, d: Math.hypot(dx, dy), dir: DIRS[Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360 / 45) % 8] });
    });
    list.sort((a, b) => a.d - b.d);
    // Jogos com escala conhecida (GTA 6: 1 unidade = 32 m) mostram a distância de verdade e só o que está num
    // raio de 2 km; se nada estiver no raio, mostram os 3 mais próximos. Nos outros, os 12 mais próximos.
    const mpu = game.metrosPorUnidade;
    const RAIO_M = 2000;
    let top, foraDoRaio = false, noRaioTotal = 0;
    if (mpu) {
      const noRaio = list.filter((x) => x.d * mpu <= RAIO_M);
      noRaioTotal = noRaio.length;
      top = noRaio.slice(0, 30); // a lista mostra até 30, os mais perto
      if (!top.length) { top = list.slice(0, 3); foraDoRaio = true; }
    } else top = list.slice(0, 12);
    const distTxt = (d) => { const m = d * mpu; return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`; };
    $('nearTitulo').textContent = !mpu ? 'Mais próximos não encontrados'
      : foraDoRaio ? 'Nada num raio de 2 km · os mais próximos'
        : noRaioTotal > top.length ? `Num raio de 2 km · ${noRaioTotal} itens (os ${top.length} mais perto)`
          : `Num raio de 2 km · ${top.length} ${top.length === 1 ? 'item' : 'itens'}`;
    top.forEach(({ m }) => L.polyline([latlng, m.getLatLng()], { color: game.accent, weight: 1.5, opacity: 0.6, dashArray: '4 4', interactive: false }).addTo(nearLayer));
    const maxD = top.length ? top[top.length - 1].d : 1;
    $('nearList').innerHTML = top.map(({ m, d, dir }) => `
      <li><button data-near="${esc(m._item.id)}"><span class="ico" style="${icoBg(m._cat)}">${catIco(m._cat)}</span>
        <span class="near-name">${esc(m._item.name)}<small>${esc(m._cat.name)}</small></span>
        <span class="near-dist" title="${mpu ? 'Distância em linha reta' : 'Distância relativa'}">${dir}${mpu ? `<small>${distTxt(d)}</small>` : `<i class="bar" style="width:${Math.max(6, Math.round((d / maxD) * 56))}px"></i>`}</span></button></li>`).join('')
      || '<li class="empty">Nada visível e não encontrado por perto. Confira os filtros.</li>';
    $('nearPanel').hidden = false;
  }
  $('nearList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-near]');
    if (b) flyTo(b.dataset.near);
  });
  $('nearBtn').onclick = () => {
    if (nearMode) { setNearMode(false); return; }
    setNearMode(true);
    if (isMobile()) $('sidebar').classList.remove('show');
    toast('Toque no mapa para ver o que tem perto (ou clique com o botão direito a qualquer momento).');
  };
  $('nearClose').onclick = () => clearNear();
  map.on('contextmenu', (e) => { if (!editing) showNear(e.latlng); });

  // ---------- rota de coleta ----------
  let route = null; // { cat, ids: [...], latlngs }
  function clearRoute() {
    routeLayer.clearLayers();
    route = null;
    $('routePanel').hidden = true;
  }
  function routeLength(pts) {
    let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return s;
  }
  // vizinho mais próximo + melhoria 2-opt (caminho aberto a partir do ponto inicial)
  function solveRoute(start, pts) {
    const left = pts.slice(); const order = [];
    let cur = start;
    while (left.length) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < left.length; i++) { const d = Math.hypot(left[i].x - cur.x, left[i].y - cur.y); if (d < bd) { bd = d; bi = i; } }
      cur = left.splice(bi, 1)[0]; order.push(cur);
    }
    if (order.length <= 400) {
      const path = [start, ...order];
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      let improved = true, guard = 0;
      while (improved && guard++ < 60) {
        improved = false;
        for (let i = 1; i < path.length - 2; i++) {
          for (let k = i + 1; k < path.length - 1; k++) {
            const d0 = dist(path[i - 1], path[i]) + dist(path[k], path[k + 1]);
            const d1 = dist(path[i - 1], path[k]) + dist(path[i], path[k + 1]);
            if (d1 + 1e-9 < d0) { path.splice(i, k - i + 1, ...path.slice(i, k + 1).reverse()); improved = true; }
          }
        }
      }
      return path.slice(1);
    }
    return order;
  }
  function buildRoute(cat) {
    clearRoute();
    const items = allItems(cat).filter((it) => !found.has(it.id));
    if (items.length < 2) { toast('Faltam menos de 2 itens nesta categoria.'); return; }
    if (hidden.has(cat.id)) { hidden.delete(cat.id); saveHidden(); }
    const nearPt = nearLayer.getLayers().find((l) => l instanceof L.CircleMarker);
    const start = toXY(nearPt ? nearPt.getLatLng() : map.getCenter());
    const ordered = solveRoute(start, items.map((it) => ({ x: it.x, y: it.y, id: it.id, name: it.name })));
    const latlngs = ordered.map((p) => toLatLng(p.x, p.y));
    L.polyline(latlngs, { color: '#111', weight: 6, opacity: 0.5, interactive: false }).addTo(routeLayer);
    L.polyline(latlngs, { color: game.accent2, weight: 3, opacity: 0.95, dashArray: '8 6', interactive: false }).addTo(routeLayer);
    ordered.forEach((p, i) => {
      L.marker(toLatLng(p.x, p.y), {
        icon: L.divIcon({ className: 'route-num', html: `<span>${i + 1}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: `${i + 1}. ${p.name}`, zIndexOffset: 1000,
      }).on('click', () => flyTo(p.id)).addTo(routeLayer);
    });
    route = { cat, ids: ordered.map((p) => p.id), len: routeLength([start, ...ordered]) };
    map.fitBounds(L.latLngBounds(latlngs).pad(0.15), { animate: false });
    if (isMobile()) $('sidebar').classList.remove('show');
    updateRoutePanel();
  }
  function updateRoutePanel() {
    if (!route) return;
    const left = route.ids.filter((id) => !found.has(id));
    $('routeInfo').innerHTML = `<b>${txtIco(route.cat)} Rota: ${esc(route.cat.name)}</b><br>${left.length} de ${route.ids.length} paradas restantes`;
    $('routeNext').disabled = !left.length;
    $('routePanel').hidden = false;
  }
  $('routeNext').onclick = () => {
    const next = route && route.ids.find((id) => !found.has(id));
    if (next) flyTo(next);
  };
  $('routeClear').onclick = clearRoute;

  // ---------- modo editor ----------
  function setEditing(on) {
    editing = on;
    if (on) setNearMode(false);
    document.querySelector('.map-wrap').classList.toggle('editing', on);
    $('editorBtn').textContent = on ? 'Sair do editor' : '+ Adicionar local';
  }

  map.on('click', (e) => {
    if (nearMode) { showNear(e.latlng); return; }
    if (!editing) return;
    pendingPoint = toXY(e.latlng);
    const sel = $('addCat');
    sel.innerHTML = game.groups.map((g) => `<optgroup label="${esc(g.name)}">${
      g.categories.map((c) => `<option value="${esc(c.id)}">${c.icon} ${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
    $('addCoords').textContent = `Posição: X ${pendingPoint.x} · Y ${pendingPoint.y}`;
    $('addForm').reset();
    const last = store.get(key('lastCat'), null);
    if (last && catIndex.has(last)) sel.value = last;
    $('addDialog').showModal();
  });

  $('addDialog').addEventListener('close', () => {
    if ($('addDialog').returnValue !== 'ok' || !pendingPoint) return;
    const f = new FormData($('addForm'));
    const item = {
      id: `custom-${Date.now().toString(36)}`,
      name: String(f.get('name')).trim() || 'Sem nome',
      desc: String(f.get('desc') || '').trim(),
      cat: f.get('cat'), x: pendingPoint.x, y: pendingPoint.y, custom: true,
    };
    custom.push(item);
    store.set(key('custom'), custom);
    store.set(key('lastCat'), item.cat);
    hidden.delete(item.cat);
    store.set(key('hidden'), [...hidden]);
    openCats.add(item.cat);
    districtStats = null;
    buildMarkers();
    renderSidebar();
    pendingPoint = null;
  });

  function deleteCustom(id) {
    custom = custom.filter((c) => c.id !== id);
    found.delete(id);
    delete notes[id];
    store.set(key('custom'), custom);
    store.set(key('found'), [...found]);
    store.set(key('notas'), notes);
    map.closePopup();
    districtStats = null;
    buildMarkers();
    renderSidebar();
  }

  function download(name, text, type = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportCustom() {
    if (!custom.length) { toast('Você ainda não adicionou nenhum local.'); return; }
    const byCat = {};
    custom.forEach((c) => { (byCat[c.cat] ||= []).push([c.name, c.x, c.y, c.desc]); });
    download(`locais-${game.id}.json`, JSON.stringify(byCat, null, 2));
  }

  // ---------- backup e restauração do progresso ----------
  function backupData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) data[k] = localStorage.getItem(k);
    }
    return { app: 'mapa-interativo', versao: 1, criado: new Date().toISOString(), dados: data };
  }
  const b64u = {
    enc: (bytes) => { let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec: (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); },
  };
  async function makeCode() {
    const json = new TextEncoder().encode(JSON.stringify(backupData()));
    if ('CompressionStream' in window) {
      const buf = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      return 'MI1.' + b64u.enc(new Uint8Array(buf));
    }
    return 'MI0.' + b64u.enc(json);
  }
  async function readCode(code) {
    code = code.trim();
    const [tag, body] = [code.slice(0, 4), code.slice(4)];
    if (tag === 'MI1.') {
      const buf = await new Response(new Blob([b64u.dec(body)]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      return JSON.parse(buf);
    }
    if (tag === 'MI0.') return JSON.parse(new TextDecoder().decode(b64u.dec(body)));
    return JSON.parse(code); // conteúdo de um arquivo .json
  }
  function restore(backup) {
    if (!backup || backup.app !== 'mapa-interativo' || typeof backup.dados !== 'object') throw new Error('formato');
    const entries = Object.entries(backup.dados).filter(([k, v]) => k.startsWith(PREFIX) && typeof v === 'string');
    if (!confirm(`Restaurar o backup de ${new Date(backup.criado).toLocaleString('pt-BR')}? O progresso atual deste navegador será substituído.`)) return false;
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
    entries.forEach(([k, v]) => localStorage.setItem(k, v));
    location.hash = '';
    location.reload();
    return true;
  }
  $('backupBtn').onclick = () => { $('backupCode').value = ''; $('backupDialog').showModal(); };
  $('bkDownload').onclick = () => download(`mapa-interativo-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backupData(), null, 1));
  $('bkCopy').onclick = async () => {
    const code = await makeCode();
    $('backupCode').value = code;
    toast((await copyText(code)) ? 'Código copiado! Cole no outro aparelho.' : 'Copie o código da caixa.');
  };
  $('bkFile').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try { restore(JSON.parse(await file.text())); } catch { toast('Arquivo de backup inválido.'); }
  };
  $('bkApply').onclick = async () => {
    try { restore(await readCode($('backupCode').value)); } catch { toast('Código inválido.'); }
  };

  // ---------- eventos da interface ----------
  $('gameTabs').innerHTML = Object.values(GAMES).map((g) => `<button data-id="${esc(g.id)}">${esc(g.short)}</button>`).join('')
    + (window.BLOG ? '<button data-facts="1" class="facts-tab" title="Blog: curiosidades e guias"><span class="fi">📰</span><span class="fl"> Blog</span></button>' : '');
  $('gameTabs').querySelectorAll('button[data-id]').forEach((b) => {
    b.onclick = () => { closeFacts(); closeStats(); setEditing(false); loadGame(b.dataset.id); history.replaceState(null, '', `#${b.dataset.id}`); };
  });
  $('gameTabs').querySelector('[data-facts]')?.addEventListener('click', () => openFacts());

  // ---------- chat com IA (DeepSeek, via função do Vercel que guarda a chave) ----------
  const CHAT_URL = '/api/chat';
  const chatHist = {}; // jogo -> [{role, content}]
  const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const STOP = new Set('onde como qual quais para pelo pela com sem que uma uns umas dos das nos nas por mais tem ter isso esse essa este esta perto acho achar encontro encontrar fica ficam sao estao the and'.split(' '));
  function chatContext(pergunta) {
    const termos = semAcento(pergunta).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
    const achados = [];
    catIndex.forEach(({ cat, group }) => {
      const catTxt = semAcento(cat.name + ' ' + group.name);
      allItems(cat).forEach((it) => {
        const nome = semAcento(it.name + ' ' + (it.en || '') + ' ' + (it.area || ''));
        const resto = semAcento((it.desc || '') + ' ' + (it.req || '') + ' ' + (it.type || ''));
        let sc = 0;
        for (const t of termos) { if (nome.includes(t)) sc += 3; if (catTxt.includes(t)) sc += 2; if (resto.includes(t)) sc += 1; }
        if (sc) achados.push({ it, cat, sc });
      });
    });
    achados.sort((a, b) => b.sc - a.sc);
    const aberto = [...markers.values()].find((m) => m.isPopupOpen());
    const lista = (aberto ? [{ it: aberto._item, cat: aberto._cat }] : []).concat(achados.slice(0, 14));
    const vistos = new Set();
    const linhas = lista.filter(({ it }) => !vistos.has(it.id) && vistos.add(it.id)).map(({ it, cat }) => [
      `[${it.id}] ${it.name}`, cat.name, it.nc ? 'não confirmado' : (TRUST[cat.trust]?.label || 'seu'),
      `x ${Math.round(it.x)}, y ${Math.round(it.y)}`, found.has(it.id) ? 'JÁ ENCONTRADO' : '',
      it.req ? `requisito: ${it.req}` : '',
      it.desc ? `descrição: ${it.desc.slice(0, 220)}` : '',
    ].filter(Boolean).join(' | '));
    // requisito da categoria aparece uma vez só (não em cada linha)
    const reqCats = [...new Set(lista.filter(({ cat }) => cat.req).map(({ cat }) => `${cat.name}: ${cat.req}`))];
    const cats = [...catIndex.values()].map(({ cat }) => { const its = allItems(cat); return `${cat.name}: ${its.filter((i) => found.has(i.id)).length}/${its.length}`; });
    return (aberto ? 'O usuário está com este local aberto no mapa (primeira linha).\n' : '')
      + (linhas.length ? 'Locais relacionados:\n' + linhas.join('\n') : 'Nenhum local relacionado encontrado nos dados.')
      + (reqCats.length ? '\nRequisitos das categorias:\n' + reqCats.join('\n') : '')
      + '\nProgresso do usuário por categoria: ' + cats.join('; ');
  }
  function chatFormat(texto) {
    let h = esc(texto)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\[\[([\w.-]+)\]\]/g, (m, id) => (markers.has(id) || [...catIndex.values()].some(({ cat }) => cat.items.some((i) => i.id === id))
        ? `<button class="chat-go" data-go="${id}">🗺️ ${esc((markers.get(id)?._item.name) || 'Ver no mapa')}</button>` : ''));
    return h.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  }
  // sugestões de perguntas de cada jogo (aparecem como exemplo no campo e como botões nas boas-vindas)
  const SUGESTOES = {
    gta6: [
      'Onde ficam os meteoritos perto de Vice City?',
      'Quais cartas colecionáveis ainda me faltam?',
      'Onde acho pacotes escondidos em Port Gellhorn?',
      'Como funcionam os pontos de meditação?',
      'Quais lojas posso assaltar em Vice Beach?',
      'Onde ficam os bancos e cofres-fortes?',
      'O que tem de exclusivo da Ultimate Edition?',
      'Onde encontro arte de rua Ahol?',
    ],
    rdr2: [
      'Onde acho ossos de dinossauro perto de Valentine?',
      'O que preciso para caçar o urso lendário?',
      'Onde ficam os peixes lendários?',
      'Quais orquídeas o Algernon pede?',
      'Onde fica o túmulo do Arthur?',
      'Onde encontro ginseng do Alasca?',
      'Quais itens só dá para pegar no epílogo?',
      'Onde ficam as rochas entalhadas?',
    ],
    zelda: [
      'Quais Skulltulas aparecem só à noite?',
      'Onde ficam os Pedaços de Coração do Lago Hylia?',
      'Como aprendo a Canção das Tempestades?',
      'Onde ficam as Grandes Fadas?',
      'Quais Skulltulas precisam de insetos?',
      'O que ganho com 50 Skulltulas Douradas?',
      'Quais músicas o Sheik ensina?',
      'Onde consigo as 4 garrafas?',
    ],
  };
  let sugestaoTimer = null, sugestaoIdx = 0;
  const sugestoes = () => SUGESTOES[game.id] || [];
  function trocarExemplo() {
    const lista = sugestoes();
    if (!lista.length) return;
    sugestaoIdx = (sugestaoIdx + 1) % lista.length;
    const inp = $('chatInput');
    inp.classList.add('troca');
    setTimeout(() => { inp.placeholder = `Ex.: ${lista[sugestaoIdx]}`; inp.classList.remove('troca'); }, 180);
  }
  function iniciarExemplos() {
    clearInterval(sugestaoTimer);
    sugestaoIdx = Math.floor(Math.random() * sugestoes().length);
    $('chatInput').placeholder = `Ex.: ${sugestoes()[sugestaoIdx] || ''}`;
    sugestaoTimer = setInterval(trocarExemplo, 5000); // muda o exemplo a cada 5 segundos
  }
  function chatRender() {
    const h = chatHist[game.id] || [];
    $('chatGame').textContent = game.name;
    const chips = [...sugestoes()].sort(() => Math.random() - 0.5).slice(0, 4)
      .map((q) => `<button class="chat-sug" data-sug="${esc(q)}">${esc(q)}</button>`).join('');
    const outro = Object.values(GAMES).filter((g) => g.id !== game.id).map((g) => g.name).join(' ou ');
    $('chatMsgs').innerHTML = (h.length ? '' : `<div class="chat-msg bot"><p>Olá! Pergunte o que quiser sobre <b>${esc(game.name)}</b>: onde achar itens, requisitos de missões, dicas de coleta… Eu uso os dados deste mapa para responder.</p><p class="chat-dica">Para perguntar sobre ${outro}, troque o jogo no topo da tela.</p><div class="chat-sugs">${chips}</div></div>`)
      + h.map((m) => `<div class="chat-msg ${m.role === 'user' ? 'me' : 'bot'}">${m.role === 'user' ? `<p>${esc(m.content)}</p>` : chatFormat(m.content)}</div>`).join('');
    $('chatMsgs').scrollTop = $('chatMsgs').scrollHeight;
  }
  async function chatSend(pergunta) {
    const h = (chatHist[game.id] ||= []);
    h.push({ role: 'user', content: pergunta });
    chatRender();
    $('chatMsgs').insertAdjacentHTML('beforeend', '<div class="chat-msg bot typing"><p>Pensando…</p></div>');
    $('chatMsgs').scrollTop = $('chatMsgs').scrollHeight;
    $('chatSend').disabled = true;
    try {
      const r = await fetch(CHAT_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jogo: game.id, mensagens: h.slice(-12), contexto: chatContext(pergunta) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || ([404, 405, 501].includes(r.status) ? 'O chat só funciona no site publicado (Vercel).' : `Erro ${r.status}.`));
      h.push({ role: 'assistant', content: j.resposta });
    } catch (e) {
      h.pop();
      chatRender();
      $('chatMsgs').insertAdjacentHTML('beforeend', `<div class="chat-msg bot erro"><p>⚠ ${esc(e.message || 'Falha ao falar com a IA.')}</p></div>`);
      $('chatInput').value = pergunta;
      $('chatSend').disabled = false;
      return;
    }
    $('chatSend').disabled = false;
    chatRender();
  }
  $('chatBtn').onclick = () => { $('chatPanel').hidden = false; $('chatBtn').hidden = true; chatRender(); iniciarExemplos(); if (!mobileUI) $('chatInput').focus(); };
  $('chatClose').onclick = () => { $('chatPanel').hidden = true; $('chatBtn').hidden = false; clearInterval(sugestaoTimer); if (mobileUI) setTab('mapa'); };
  $('chatClear').onclick = () => { chatHist[game.id] = []; chatRender(); };
  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('chatInput').value.trim();
    if (!q || $('chatSend').disabled) return;
    $('chatInput').value = '';
    chatSend(q);
  });
  $('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('chatForm').requestSubmit(); } });
  $('chatMsgs').addEventListener('click', (e) => {
    const sug = e.target.closest('[data-sug]');
    if (sug) { if (!$('chatSend').disabled) chatSend(sug.dataset.sug); return; }
    const b = e.target.closest('[data-go]');
    if (!b) return;
    if (isMobile()) { $('chatPanel').hidden = true; $('chatBtn').hidden = false; }
    flyTo(b.dataset.go);
  });

  // ---------- interface de celular (estilo app) ----------
  let mobileUI = isMobile();
  let detailId = null;
  document.body.classList.toggle('mobile-ui', mobileUI);

  function openItem(m) {
    if (mobileUI) showDetail(m); else m.openPopup();
  }
  function showDetail(m, center = true) {
    mexeu(); // abriu um item: não refazer a visão padrão se a janela mudar de tamanho
    detailId = m._item.id;
    $('detailBody').innerHTML = popupHtml(m._item, m._cat);
    const img = $('detailBody').querySelector('.pop-img img');
    if (img) img.onerror = () => img.closest('.pop-img').remove();
    openSheet('detailSheet');
    if (!m._item.custom) history.replaceState(null, '', `#${game.id}/${encodeURIComponent(m._item.id)}`);
    if (center) {
      // deixa o marcador visível acima da ficha
      setTimeout(() => {
        const pt = map.latLngToContainerPoint(m.getLatLng());
        const sheetH = $('detailSheet').getBoundingClientRect().height;
        const alvo = (map.getSize().y - sheetH) / 2;
        map.panBy([0, pt.y - Math.max(70, alvo)], { animate: true });
      }, 60);
    }
  }
  function closeDetail() {
    if (detailId) {
      const ta = $('detailBody').querySelector('textarea[data-note]');
      if (ta) { clearTimeout(noteTimer); saveNote(ta.dataset.note, ta.value); updateMarkerIcon(detailId); }
      detailId = null;
      if (location.hash.includes('/')) history.replaceState(null, '', `#${game.id}`);
    }
  }

  const SHEETS = ['sidebar', 'moreSheet', 'detailSheet'];
  function openSheet(id) {
    closeSheets(id);
    const el = $(id);
    el.style.transform = '';
    el.classList.add('show'); // o painel fica sempre no lugar, fora da tela; só desliza (sem esconder/mostrar)
    $('backdrop').hidden = id === 'detailSheet'; // a ficha do item deixa o mapa livre
    setTab(id === 'sidebar' ? 'categorias' : id === 'moreSheet' ? 'mais' : 'mapa');
  }
  function closeSheets(except) {
    SHEETS.filter((id) => id !== except).forEach((id) => {
      const el = $(id);
      if (id === 'detailSheet' && el.classList.contains('show')) closeDetail();
      el.classList.remove('show');
      el.style.transform = '';
    });
    if (!except) { $('backdrop').hidden = true; setTab('mapa'); }
  }
  function setTab(t) {
    document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  }
  $('backdrop').addEventListener('click', () => closeSheets());
  $('detailClose').onclick = () => closeSheets();

  // arrastar a alça para baixo fecha o painel
  document.querySelectorAll('[data-drag]').forEach((grab) => {
    const sheet = grab.closest('.sheet, .sidebar');
    let y0 = null, dy = 0;
    const start = (e) => { y0 = (e.touches ? e.touches[0] : e).clientY; dy = 0; sheet.classList.add('dragging'); };
    const move = (e) => { if (y0 === null) return; dy = Math.max(0, (e.touches ? e.touches[0] : e).clientY - y0); sheet.style.transform = `translateY(${dy}px)`; };
    const end = () => {
      if (y0 === null) return;
      sheet.classList.remove('dragging');
      if (dy > 90) closeSheets(); else sheet.style.transform = '';
      y0 = null;
    };
    [grab, sheet.querySelector('.sheet-title, .side-head h1')].filter(Boolean).forEach((h) => {
      h.addEventListener('touchstart', start, { passive: true });
      h.addEventListener('touchmove', move, { passive: true });
      h.addEventListener('touchend', end);
    });
  });

  function updateMore() {
    const styles = currentStyles();
    const cur = store.get(key('estilo'), 'padrao');
    const atual = styles.find((x) => x.id === cur) || styles[0];
    document.querySelector('[data-more="style"]').hidden = styles.length < 2;
    $('moreIconesLbl').textContent = `Ícones: ${ESTILOS_ICONE[estiloIcone]}`;
    if (comPainel()) {
      setIco($('moreStyleIcon'), 'stack-2', '#b18cff');
      $('moreStyleLbl').textContent = `Tipo de mapa: ${atual.name}`;
    } else { // como era: mostra o próximo estilo
      const next = styles[(styles.indexOf(atual) + 1) % styles.length];
      setIco($('moreStyleIcon'), cur === 'padrao' ? 'moon' : 'sun', cur === 'padrao' ? '#b18cff' : '#ffc24b');
      $('moreStyleLbl').textContent = `Mapa: ${next.name}`;
    }
    $('moreTela').hidden = !('wakeLock' in navigator);
    setIco($('moreTelaIcon'), telaLigada ? 'sun' : 'zzz', telaLigada ? '#ffc24b' : '#8b92a1');
    $('moreTelaLbl').textContent = telaLigada ? 'Tela sempre ligada: sim' : 'Tela sempre ligada: não';
    $('moreNotice').innerHTML = game.notice || '';
    $('moreCredit').innerHTML = game.credit || '';
  }
  $('tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    const t = b.dataset.tab;
    closeFacts(); closeStats();
    if (!$('chatPanel').hidden && t !== 'ia') $('chatClose').click();
    if (t === 'mapa') { closeSheets(); setNearMode(false); }
    if (t === 'categorias') { if ($('sidebar').classList.contains('show')) closeSheets(); else openSheet('sidebar'); }
    if (t === 'perto') { closeSheets(); setNearMode(true); setTab('perto'); toast('Toque no mapa para ver o que tem perto.'); }
    if (t === 'ia') { closeSheets(); $('chatBtn').click(); setTab('ia'); }
    if (t === 'mais') { if ($('moreSheet').classList.contains('show')) closeSheets(); else { updateMore(); openSheet('moreSheet'); } }
  });
  $('moreSheet').addEventListener('click', (e) => {
    const b = e.target.closest('[data-more]');
    if (!b) return;
    const a = b.dataset.more;
    if (a === 'icones') {
      const ids = Object.keys(ESTILOS_ICONE);
      aplicarEstiloIcone(ids[(ids.indexOf(estiloIcone) + 1) % ids.length]);
      updateMore();
      toast(`Estilo dos ícones: ${ESTILOS_ICONE[estiloIcone]}`);
      return;
    }
    if (a === 'tela') {
      telaLigada = !telaLigada;
      store.set(PREFIX + 'telaLigada', telaLigada);
      atualizarTela(); updateMore();
      toast(telaLigada ? 'A tela não vai apagar enquanto o mapa estiver aberto.' : 'A tela volta a apagar normalmente.');
      return;
    }
    if (a !== 'style' || comPainel()) closeSheets();
    if (a === 'stats') openStats();
    if (a === 'sessao') document.dispatchEvent(new CustomEvent('mapa:sessao'));
    if (a === 'facts') openFacts();
    if (a === 'style') { if (comPainel()) abrirCamadas(true); else { proximoEstilo(); updateMore(); } }
    if (a === 'backup') $('backupBtn').click();
    if (a === 'add') { setEditing(true); toast('Toque no mapa onde quer adicionar o local.'); }
    if (a === 'export') exportCustom();
    if (a === 'reset') $('resetBtn').click();
  });
  // ---------- ícones de traço (icones.js) e estilo escolhido: A, B ou C ----------
  const ESTILOS_ICONE = { a: 'Vice neon', b: 'Pôr do sol', c: 'Leonida colorido' };
  let estiloIcone = store.get(PREFIX + 'estiloIcone', 'b');
  const icParam = new URLSearchParams(location.search).get('icones'); // ex.: ?icones=c
  if (ESTILOS_ICONE[icParam]) estiloIcone = icParam;
  if (!ESTILOS_ICONE[estiloIcone]) estiloIcone = 'b';
  function icoSvg(nome) {
    const d = (window.ICONES || {})[nome];
    return d ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>` : '';
  }
  function setIco(el, nome, cor) {
    if (!el) return;
    el.dataset.ico = nome;
    if (cor) el.style.setProperty('--c', cor);
    el.innerHTML = icoSvg(nome);
  }
  function aplicarEstiloIcone(id) {
    estiloIcone = id;
    store.set(PREFIX + 'estiloIcone', id);
    Object.keys(ESTILOS_ICONE).forEach((k) => document.body.classList.toggle(`ic-${k}`, k === id));
  }
  document.querySelectorAll('[data-ico]').forEach((el) => setIco(el, el.dataset.ico));
  aplicarEstiloIcone(estiloIcone);

  // ---------- interface para os módulos à parte (sessao.js, reportar.js) ----------
  // Só o necessário, sem expor o estado inteiro. Os módulos ouvem os eventos mapa:jogo, mapa:found e mapa:reportar.
  window.mapaApp = {
    map, store, PREFIX, esc, toast, icoSvg, catIco, txtIco, icoBg, toLatLng, toXY, solveRoute, districtOf,
    get game() { return game; }, get mobileUI() { return mobileUI; },
    achado: (id) => found.has(id),
    alternarAchado: toggleFound,
    irPara: flyTo,
    abrirItem: (id) => { const m = markers.get(id); if (m) openItem(m); },
    // itens que o mapa tem carregados agora (respeita "Incluir sem prova" e a época), com a categoria e o grupo
    itens: () => { const out = []; markers.forEach((m) => out.push({ item: m._item, cat: m._cat, grupo: catIndex.get(m._cat.id)?.group })); return out; },
    item: (id) => { const m = markers.get(id); return m ? { item: m._item, cat: m._cat } : null; },
    definirFiltro(fn) { filtroExtra = fn; refreshMarkers(); renderSidebar(); },
    fecharPaineis: () => { map.closePopup(); if (mobileUI) closeSheets(); },
    mexeuNoMapa: () => mexeu(), // um módulo moveu o mapa: não refazer a visão padrão por cima
  };

  // ---------- tela sempre ligada (celular) ----------
  // Screen Wake Lock: o navegador solta a trava quando a aba fica oculta; pedimos de novo ao voltar.
  let telaLigada = store.get(PREFIX + 'telaLigada', true);
  let trava = null;
  async function atualizarTela() {
    if (!('wakeLock' in navigator)) return;
    const querer = telaLigada && mobileUI && document.visibilityState === 'visible';
    if (querer && !trava) {
      try {
        trava = await navigator.wakeLock.request('screen');
        trava.addEventListener('release', () => { trava = null; });
      } catch { trava = null; } // ex.: modo economia de bateria
    } else if (!querer && trava) {
      const t = trava; trava = null;
      try { await t.release(); } catch { /* já solta */ }
    }
  }
  document.addEventListener('visibilitychange', atualizarTela);
  // alguns navegadores só liberam a trava depois de um toque na página
  document.addEventListener('pointerdown', () => { if (!trava) atualizarTela(); }, { passive: true });
  atualizarTela();

  // trocar entre celular e computador (girar a tela, redimensionar)
  window.addEventListener('resize', () => {
    if (isMobile() === mobileUI) return;
    mobileUI = isMobile();
    document.body.classList.toggle('mobile-ui', mobileUI);
    atualizarTela();
    map.closePopup(); closeSheets();
    if (game) buildMarkers();
  });

  // ---------- painel 100% ----------
  let statsSort = 'grupo';
  const pct = (d, t) => (t ? Math.round((d / t) * 100) : 0);
  const bar = (d, t) => `<div class="sbar"><div style="width:${t ? (d / t) * 100 : 0}%"></div></div>`;
  function statsRow(cat, items) {
    const done = items.filter((it) => found.has(it.id)).length;
    const left = items.length - done;
    return { cat, done, total: items.length, left, html: `
      <div class="srow ${left === 0 ? 'complete' : ''}">
        <span class="ico" style="${icoBg(cat)}">${catIco(cat)}</span>
        <span class="sname">${esc(cat.name)} ${trustBadge(cat, false)}</span>
        ${bar(done, items.length)}
        <span class="snum">${done}/${items.length}</span>
        <span class="sleft">${left === 0 ? '✅ completo' : `faltam ${left}`}</span>
        <span class="sact">
          <button data-stat-solo="${esc(cat.id)}" title="Mostrar só esta categoria no mapa">SÓ</button>
          ${left >= 2 ? `<button data-stat-route="${esc(cat.id)}" title="Traçar rota pelos que faltam">🧭</button>` : ''}
        </span>
      </div>` };
  }
  function openStats() {
    closeFacts();
    const rows = [];
    let total = 0, done = 0, catsDone = 0, catsAll = 0;
    const groupsHtml = game.groups.map((g) => {
      const gr = g.categories.map((c) => ({ c, items: allItems(c) })).filter((x) => x.items.length).map((x) => statsRow(x.c, x.items));
      if (!gr.length) return '';
      const gd = gr.reduce((n, r) => n + r.done, 0), gt = gr.reduce((n, r) => n + r.total, 0);
      total += gt; done += gd; catsAll += gr.length; catsDone += gr.filter((r) => !r.left).length;
      rows.push(...gr);
      return `<section class="sgroup"><h2><span>${grpIco(g)} ${esc(g.name)}</span><span class="snum">${gd}/${gt} · ${pct(gd, gt)}%</span></h2>${bar(gd, gt)}${gr.map((r) => r.html).join('')}</section>`;
    }).join('');
    let body = groupsHtml;
    if (statsSort !== 'grupo') {
      const sorted = rows.filter((r) => r.left > 0).sort(statsSort === 'perto'
        ? (a, b) => a.left - b.left || pct(b.done, b.total) - pct(a.done, a.total)
        : (a, b) => b.left - a.left);
      const complete = rows.filter((r) => !r.left);
      body = `<section class="sgroup">${sorted.map((r) => r.html).join('') || '<p class="empty">Tudo completo! 🎉</p>'}</section>`
        + (complete.length ? `<section class="sgroup"><h2><span>✅ Completas</span><span class="snum">${complete.length}</span></h2>${complete.map((r) => r.html).join('')}</section>` : '');
    }
    $('statsTitle').textContent = `Progresso 100% — ${game.name}`;
    $('statsSummary').innerHTML = `
      <div class="sbig"><b>${pct(done, total)}%</b><span>${done} de ${total} itens encontrados</span></div>
      <div class="sbig"><b>${catsDone}/${catsAll}</b><span>categorias completas</span></div>
      <div class="sbig"><b>${total - done}</b><span>itens faltando</span></div>
      ${includeNc ? '' : (game._hasNc ? '<div class="snote">Registros sem prova não entram na conta (ligue “Incluir sem prova” para contá-los).</div>' : '')}`;
    // regiões: distritos do GTA 6
    if (game.districts) {
      const st = new Map(game.districts.map((d) => [d.name, { d: 0, t: 0 }]));
      catIndex.forEach(({ cat }) => allItems(cat).forEach((it) => {
        const dd = districtOf(it); if (!dd) return;
        const x = st.get(dd.name); x.t++; if (found.has(it.id)) x.d++;
      }));
      $('statsRegions').innerHTML = `<section class="sgroup"><h2><span>🗺️ Por distrito</span><span class="snum">contornos aproximados</span></h2>
        <div class="sregions">${[...st].sort((a, b) => b[1].t - a[1].t).map(([n, x]) => `
          <div class="sregion"><span>${esc(n)}</span>${bar(x.d, x.t)}<span class="snum">${x.d}/${x.t} · ${pct(x.d, x.t)}%</span></div>`).join('')}</div></section>`;
    } else $('statsRegions').innerHTML = '';
    $('statsBody').innerHTML = body;
    document.querySelectorAll('#statsSort button').forEach((b) => b.classList.toggle('active', b.dataset.sort === statsSort));
    $('statsView').hidden = false;
    $('statsBtn').classList.add('accent');
  }
  function closeStats() {
    if ($('statsView').hidden) return;
    $('statsView').hidden = true;
    $('statsBtn').classList.remove('accent');
  }
  $('statsBtn').onclick = () => ($('statsView').hidden ? openStats() : closeStats());
  $('progressLabel').title = 'Abrir o painel 100%';
  $('progressLabel').style.cursor = 'pointer';
  $('progressLabel').onclick = openStats;
  $('statsClose').onclick = closeStats;
  $('statsSort').addEventListener('click', (e) => { const b = e.target.closest('[data-sort]'); if (b) { statsSort = b.dataset.sort; openStats(); } });
  $('statsBody').addEventListener('click', (e) => {
    const solo = e.target.closest('[data-stat-solo]'), rt = e.target.closest('[data-stat-route]');
    const id = (solo || rt)?.dataset.statSolo || (solo || rt)?.dataset.statRoute;
    if (!id || !catIndex.has(id)) return;
    const { cat } = catIndex.get(id);
    closeStats();
    if (rt) { buildRoute(cat); return; }
    if (soloCat !== cat.id) toggleSolo(cat);
    const pts = allItems(cat).map((it) => toLatLng(it.x, it.y));
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.1), { animate: false });
    toast(`Mostrando só: ${cat.name}. Clique em “SÓ” de novo para voltar.`);
  });

  // ---------- blog (posts em dados/blog.js) ----------
  // textos e links vêm do nosso arquivo dados/blog.js; imagens só locais (imagens/) ou https
  const BLOG_FILTROS = [['todos', 'Todos'], ['gta6', 'GTA VI'], ['rdr2', 'RDR II'], ['zelda', 'Zelda'], ['serie', 'Rockstar']];
  const JOGO_ROTULO = { gta6: 'GTA VI', rdr2: 'RDR II', zelda: 'ZELDA', serie: 'Rockstar' };
  let blogFiltro = 'todos';
  // posts escritos à mão (dados/blog.js) + posts automáticos das atualizações (dados/blog-auto.js), mais novos primeiro
  const posts = () => [...(window.BLOG_AUTO || []), ...(window.BLOG || [])]
    .map((p, i) => [p, i]).sort((a, b) => String(b[0].data).localeCompare(String(a[0].data)) || a[1] - b[1]).map((x) => x[0]);
  const imgSrc = (u) => localImg(u) || safeUrl(u);
  function minutosLeitura(post) {
    const txt = post.blocos.map((b) => b.p || b.h || (b.lista || []).join(' ')).join(' ');
    return Math.max(1, Math.round(txt.split(/\s+/).length / 200));
  }
  const dataBR = (d) => { const [a, m, dd] = String(d).split('-'); return dd && m && a ? `${dd}/${m}/${a}` : ''; };

  function openFacts(postId) { openBlog(typeof postId === 'string' && posts().some((p) => p.id === postId) ? postId : null); }
  function openBlog(postId) {
    if (!posts().length) return;
    closeStats();
    const post = postId && posts().find((p) => p.id === postId);
    if (post) renderPost(post); else renderBlogList();
    $('factsView').hidden = false;
    $('factsView').scrollTop = 0;
    document.querySelectorAll('#gameTabs button').forEach((b) => b.classList.toggle('active', !!b.dataset.facts));
    history.replaceState(null, '', post ? `#blog/${post.id}` : '#blog');
  }
  function renderBlogList() {
    $('factsView').classList.remove('lendo');
    $('factsTitle').textContent = 'Blog';
    $('factsTabs').innerHTML = BLOG_FILTROS.map(([id, label]) => `<button data-sec="${id}" class="${id === blogFiltro ? 'active' : ''}">${label}</button>`).join('');
    $('factsIntro').textContent = 'Histórias, curiosidades e guias sobre GTA VI e Red Dead Redemption 2 — com fontes e atalhos para o mapa.';
    const lista = posts().filter((p) => blogFiltro === 'todos' || p.jogo === blogFiltro);
    $('factsGrid').className = 'blog-grid';
    $('factsGrid').innerHTML = lista.map((p, i) => `
      <article class="post-card ${i === 0 ? 'destaque' : ''}" data-post="${esc(p.id)}" tabindex="0">
        <div class="post-capa">${imgSrc(p.capa) ? `<img src="${imgSrc(p.capa)}" alt="" loading="lazy">` : ''}<span class="post-tag tag-${esc(p.jogo)}">${esc(JOGO_ROTULO[p.jogo] || '')}</span></div>
        <div class="post-info">
          <h2>${esc(p.titulo)}</h2>
          <p>${esc(p.resumo)}</p>
          <div class="post-meta">${minutosLeitura(p)} min de leitura</div>
        </div>
      </article>`).join('') || '<p class="empty">Nenhum post nesta seção ainda.</p>';
  }
  function renderPost(post) {
    $('factsView').classList.add('lendo');
    $('factsTitle').textContent = 'Blog';
    $('factsTabs').innerHTML = '<button data-back="1">← Todos os posts</button>';
    $('factsIntro').textContent = '';
    const lista = posts();
    const i = lista.indexOf(post), ant = lista[i - 1], prox = lista[i + 1];
    const blocos = post.blocos.map((b, k) => {
      if (b.p) return `<p>${esc(b.p)}</p>`;
      if (b.h) return `<h2>${esc(b.h)}</h2>`;
      if (b.lista) return `<ul>${b.lista.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      if (b.img && imgSrc(b.img)) return `<figure class="${localImg(b.img) ? 'desenho' : ''}"><img src="${imgSrc(b.img)}" alt="${esc(b.legenda || '')}" loading="lazy">${b.legenda ? `<figcaption>${esc(b.legenda)}</figcaption>` : ''}</figure>`;
      if (b.galeria) return `<div class="post-galeria">${b.galeria.filter((g) => imgSrc(g.img)).map((g) => `<figure><a href="${imgSrc(g.img)}" target="_blank" rel="noopener"><img src="${imgSrc(g.img)}" alt="${esc(g.legenda || '')}" loading="lazy"></a>${g.legenda ? `<figcaption>${esc(g.legenda)}</figcaption>` : ''}</figure>`).join('')}</div>`;
      if (b.ver) return `<button class="post-ver" data-ver="${k}">🗺️ ${esc(b.rotulo || 'Ver no mapa')}</button>`;
      return '';
    }).join('');
    $('factsGrid').className = 'post';
    $('factsGrid').innerHTML = `
      <article class="post-artigo" data-post-id="${esc(post.id)}">
        ${imgSrc(post.capa) ? `<div class="post-hero"><img src="${imgSrc(post.capa)}" alt=""></div>` : ''}
        <span class="post-tag tag-${esc(post.jogo)}">${esc(JOGO_ROTULO[post.jogo] || '')}</span>
        <h1>${esc(post.titulo)}</h1>
        <div class="post-meta">${dataBR(post.data)} · ${minutosLeitura(post)} min de leitura</div>
        <p class="post-lead">${esc(post.resumo)}</p>
        ${blocos}
        ${(post.fontes || []).length ? `<aside class="post-fontes"><h3>Fontes</h3><ul>${post.fontes.map((f) => safeUrl(f.url) ? `<li><a href="${safeUrl(f.url)}" target="_blank" rel="noopener">${esc(f.nome)}</a></li>` : '').join('')}</ul></aside>` : ''}
        <nav class="post-nav">
          ${ant ? `<button data-post="${esc(ant.id)}"><small>← Anterior</small>${esc(ant.titulo)}</button>` : '<span></span>'}
          ${prox ? `<button data-post="${esc(prox.id)}" class="prox"><small>Próximo →</small>${esc(prox.titulo)}</button>` : '<span></span>'}
        </nav>
      </article>`;
  }
  function closeFacts() {
    if ($('factsView').hidden) return;
    $('factsView').hidden = true;
    document.querySelectorAll('#gameTabs button').forEach((b) => b.classList.toggle('active', b.dataset.id === game?.id));
    if (game) history.replaceState(null, '', `#${game.id}`);
  }
  function verNoMapa(post, ver) {
    const gid = post.jogo === 'serie' ? game.id : post.jogo;
    closeFacts();
    if (game.id !== gid) { loadGame(gid); history.replaceState(null, '', `#${gid}`); }
    if (ver.item) { flyTo(ver.item); return; }
    if (ver.epoca && game._hasEra) {
      setEra(ver.epoca);
      map.fitBounds(contentBounds() || L.latLngBounds([[-game.height / unit(), 0], [0, game.width / unit()]]), { animate: false });
      toast(ver.epoca === 'epilogo' ? 'Mostrando só o que é do epílogo. Mude em “Época” para voltar.' : 'Filtro de época alterado.');
      return;
    }
    if (ver.distritos) {
      $('showDistricts').checked = true; store.set(key('distritos'), true); toggleDistricts();
      map.fitBounds(contentBounds() || L.latLngBounds([[-game.height / unit(), 0], [0, game.width / unit()]]), { animate: false });
      return;
    }
    if (ver.cat && catIndex.has(ver.cat)) {
      const { cat } = catIndex.get(ver.cat);
      if (soloCat !== cat.id) toggleSolo(cat);
      const pts = allItems(cat).map((it) => toLatLng(it.x, it.y));
      if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.1), { animate: false });
      setTimeout(() => document.querySelector('.solo-btn.on')?.closest('.cat')?.scrollIntoView({ block: 'center' }), 50);
      toast(`Mostrando só: ${cat.name}. Toque em “SÓ” de novo para voltar.`);
    }
  }
  $('factsClose').onclick = closeFacts;
  $('factsTabs').addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { openBlog(); return; }
    const b = e.target.closest('[data-sec]');
    if (b) { blogFiltro = b.dataset.sec; renderBlogList(); }
  });
  $('factsGrid').addEventListener('click', (e) => {
    const v = e.target.closest('[data-ver]');
    if (v) {
      const post = posts().find((p) => p.id === v.closest('[data-post-id]').dataset.postId);
      verNoMapa(post, post.blocos[+v.dataset.ver].ver);
      return;
    }
    const c = e.target.closest('[data-post]');
    if (c) openBlog(c.dataset.post);
  });
  $('factsGrid').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.post-card')) openBlog(e.target.dataset.post);
  });

  $('search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { query = e.target.value.trim(); refreshMarkers(); renderSidebar(); }, 150);
  });
  $('showAll').onclick = () => { soloCat = null; beforeSolo = null; hidden.clear(); saveHidden(); };
  $('hideAll').onclick = () => { soloCat = null; beforeSolo = null; catIndex.forEach((_, id) => hidden.add(id)); saveHidden(); };
  $('hideFound').onchange = () => { store.set(PREFIX + 'ocultarEncontrados', $('hideFound').checked); refreshMarkers(); };
  $('hideFound').checked = store.get(PREFIX + 'ocultarEncontrados', false);
  function setIncludeNc(on) {
    includeNc = on;
    store.set(PREFIX + 'semProva2', on);
    $('includeNc').checked = on;
    districtStats = null;
    clearRoute(); clearNear();
    buildMarkers(); renderSidebar();
  }
  $('includeNc').onchange = () => setIncludeNc($('includeNc').checked);
  function setEra(v) {
    era = v;
    store.set(key('epoca'), v);
    $('eraFilter').value = v;
    districtStats = null;
    clearRoute(); clearNear();
    buildMarkers(); renderSidebar();
  }
  $('eraFilter').onchange = () => {
    setEra($('eraFilter').value);
    if (era !== 'todos') toast(era === 'arthur' ? 'Escondendo o que só existe no epílogo (New Austin e lendários de “The Wheel”).' : 'Mostrando só o que é exclusivo do epílogo.');
  };
  $('trustFilter').value = trustFilter;
  $('trustFilter').onchange = () => {
    trustFilter = $('trustFilter').value;
    store.set(PREFIX + 'confianca', trustFilter);
    clearRoute(); refreshMarkers(); renderSidebar();
  };
  $('editorBtn').onclick = () => setEditing(!editing);
  $('editorCancel').onclick = () => setEditing(false);
  $('exportBtn').onclick = exportCustom;
  $('resetBtn').onclick = () => {
    if (!confirm(`Zerar todo o progresso de ${game.name}? Os locais que você adicionou e as anotações continuam.`)) return;
    found.clear(); store.set(key('found'), []); districtStats = null; buildMarkers(); renderSidebar(); updateRoutePanel();
  };
  $('toggleSidebar').onclick = () => $('sidebar').classList.toggle('show');
  $('noticeClose').onclick = () => { $('notice').hidden = true; store.set(key('avisoFechado'), true); };

  map.on('mousemove', (e) => {
    if (!game) return;
    const p = toXY(e.latlng);
    $('coords').textContent = `X ${p.x} · Y ${p.y}`;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (editing) setEditing(false);
    if (nearMode) setNearMode(false);
  });

  // ---------- início ----------
  if (!openFromHash()) {
    const first = store.get(PREFIX + 'ultimoJogo', null);
    loadGame(GAMES[first] ? first : Object.keys(GAMES)[0]);
  }

  // ---------- app instalável / offline ----------
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
