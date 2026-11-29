/* Modo sessão ("segunda tela"): antes de jogar, a pessoa escolhe a região e as categorias; o site monta uma lista
   curta na ordem do caminho e mostra um item por vez, com botões grandes, a tela sempre ligada e o mapa já
   centralizado no próximo item. A sessão fica salva no aparelho (continua depois de fechar o app).
   Usa a interface window.mapaApp de app.js e os eventos mapa:jogo e mapa:found. */
(function () {
  'use strict';
  const A = window.mapaApp;
  if (!A) return;
  const $ = (id) => document.getElementById(id);
  const { esc, store, PREFIX } = A;
  const chave = () => `${PREFIX}${A.game.id}:sessao`;

  let sessao = null;      // { regiao, rotulo, cats, ids, pulados, desfazer }
  let ids = new Set();    // itens da sessão (para o filtro do mapa)
  let verTodos = false;

  // ---------- regiões ----------
  const TELA = '__tela';
  const regioesCache = new Map(); // jogo -> Map(itemId -> nome do distrito)
  function distritoDe(item) {
    let m = regioesCache.get(A.game.id);
    if (!m) { m = new Map(); regioesCache.set(A.game.id, m); }
    if (!m.has(item.id)) m.set(item.id, A.districtOf(item)?.name || '');
    return m.get(item.id);
  }
  function itensDaRegiao(regiao) {
    const todos = A.itens().filter(({ item }) => !item.custom);
    if (regiao === TELA) {
      const b = A.map.getBounds();
      return todos.filter(({ item }) => b.contains(A.toLatLng(item.x, item.y)));
    }
    return todos.filter(({ item }) => distritoDe(item) === regiao);
  }

  // ---------- configurar ----------
  let candidatos = [];     // itens da região escolhida
  const escolhidas = new Set();
  function abrirConfig() {
    A.fecharPaineis();
    const g = A.game;
    const sel = $('sesRegiao');
    const anterior = sel.value;
    sel.innerHTML = (g.districts || []).map((d) => `<option value="${esc(d.name)}">${esc(d.name)}</option>`).join('')
      + `<option value="${TELA}">O que está na tela agora</option>`;
    sel.value = [...sel.options].some((o) => o.value === anterior) ? anterior : (g.districts ? g.districts[0].name : TELA);
    escolhidas.clear();
    atualizarCategorias();
    $('sesConfig').showModal();
  }
  function atualizarCategorias() {
    candidatos = itensDaRegiao($('sesRegiao').value).filter(({ item }) => !A.achado(item.id));
    const porCat = new Map();
    candidatos.forEach((c) => {
      const e = porCat.get(c.cat.id) || { cat: c.cat, grupo: c.grupo, n: 0 };
      e.n++; porCat.set(c.cat.id, e);
    });
    [...escolhidas].forEach((id) => { if (!porCat.has(id)) escolhidas.delete(id); });
    const grupos = new Map();
    [...porCat.values()].sort((a, b) => b.n - a.n).forEach((e) => {
      const k = e.grupo?.name || '';
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(e);
    });
    const ordemGrupos = (A.game.groups || []).map((g) => g.name);
    $('sesCats').innerHTML = [...grupos].sort((a, b) => ordemGrupos.indexOf(a[0]) - ordemGrupos.indexOf(b[0])).map(([nome, lista]) => `
      <div class="ses-grupo"><div class="ses-grupo-nome">${esc(nome)}<button type="button" data-grupo="${esc(nome)}">todas</button></div>
      ${lista.map((e) => `<button type="button" class="ses-chip${escolhidas.has(e.cat.id) ? ' on' : ''}" data-cat="${esc(e.cat.id)}" aria-pressed="${escolhidas.has(e.cat.id)}">
        <span class="ico" style="${A.icoBg(e.cat)}">${A.catIco(e.cat)}</span>${esc(e.cat.name)}<b>${e.n}</b></button>`).join('')}</div>`).join('')
      || '<p class="ses-vazio">Nada faltando nesta região. 🎉</p>';
    resumo();
  }
  function selecionados() {
    return candidatos.filter(({ cat }) => escolhidas.has(cat.id));
  }
  function resumo() {
    const n = selecionados().length, max = +$('sesTamanho').value || Infinity;
    const usa = Math.min(n, max);
    $('sesResumo').textContent = !escolhidas.size ? 'Escolha uma ou mais categorias.'
      : `${usa} ${usa === 1 ? 'item' : 'itens'} na sessão${n > usa ? ` (dos ${n} que faltam, os ${usa} mais perto uns dos outros)` : ''}.`;
    $('sesComecar').disabled = !usa;
  }
  $('sesRegiao').addEventListener('change', atualizarCategorias);
  $('sesTamanho').addEventListener('change', resumo);
  $('sesCats').addEventListener('click', (e) => {
    const g = e.target.closest('[data-grupo]');
    if (g) {
      const chips = [...g.closest('.ses-grupo').querySelectorAll('[data-cat]')];
      const todas = chips.every((c) => escolhidas.has(c.dataset.cat));
      chips.forEach((c) => (todas ? escolhidas.delete(c.dataset.cat) : escolhidas.add(c.dataset.cat)));
      atualizarCategorias(); return;
    }
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    escolhidas.has(b.dataset.cat) ? escolhidas.delete(b.dataset.cat) : escolhidas.add(b.dataset.cat);
    b.classList.toggle('on'); b.setAttribute('aria-pressed', String(escolhidas.has(b.dataset.cat)));
    resumo();
  });
  $('sesCancelar').onclick = () => $('sesConfig').close();

  // monta a lista: começa no centro da região, pega os N mais próximos entre si e ordena pelo caminho mais curto
  $('sesConfig').addEventListener('submit', (e) => {
    e.preventDefault();
    const regiao = $('sesRegiao').value;
    const dist = (A.game.districts || []).find((d) => d.name === regiao);
    const c = A.map.getCenter();
    const inicio = dist ? { x: dist.x, y: dist.y } : A.toXY(c);
    let pts = selecionados().map(({ item }) => ({ x: item.x, y: item.y, id: item.id }));
    const max = +$('sesTamanho').value || Infinity;
    if (pts.length > max) {
      // os mais próximos do início, crescendo a partir do item mais perto (mantém a sessão num pedaço só)
      const escolhidos = [];
      let atual = inicio;
      const resto = pts.slice();
      while (escolhidos.length < max && resto.length) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < resto.length; i++) {
          const d = Math.hypot(resto[i].x - atual.x, resto[i].y - atual.y) + 0.35 * Math.hypot(resto[i].x - inicio.x, resto[i].y - inicio.y);
          if (d < bd) { bd = d; bi = i; }
        }
        atual = resto.splice(bi, 1)[0]; escolhidos.push(atual);
      }
      pts = escolhidos;
    }
    const ordem = A.solveRoute(inicio, pts).map((p) => p.id);
    iniciar({ regiao, rotulo: regiao === TELA ? 'Área escolhida' : regiao, cats: [...escolhidas], ids: ordem, pulados: [], inicio });
    $('sesConfig').close();
  });

  // ---------- sessão em andamento ----------
  function salvar() { store.set(chave(), sessao); }
  function ordemAtual() {
    const pul = new Set(sessao.pulados);
    return sessao.ids.filter((id) => !pul.has(id)).concat(sessao.ids.filter((id) => pul.has(id)));
  }
  const faltando = () => ordemAtual().filter((id) => !A.achado(id));
  function iniciar(s) {
    sessao = s;
    sessao.ids = sessao.ids.filter((id) => A.item(id)); // itens que sumiram dos dados saem da lista
    if (!sessao.ids.length) { encerrar(false); return; }
    ids = new Set(sessao.ids);
    salvar();
    verTodos = false;
    document.body.classList.add('sessao-on');
    $('sessao').hidden = false;
    A.map.invalidateSize({ pan: false }); // em telas baixas a barra lateral some durante a sessão
    A.definirFiltro((item) => ids.has(item.id));
    desenharCaminho();
    pedirTela();
    render(true);
    // ao abrir o app, o mapa ainda se ajusta ao tamanho da tela logo depois: centraliza de novo, se ninguém mexeu
    const centro = A.map.getCenter();
    setTimeout(() => {
      const atual = sessao && faltando()[0];
      if (atual && A.map.getCenter().distanceTo(centro) > 1e-9) centralizar(atual);
    }, 400);
  }
  function encerrar(perguntar = true) {
    if (perguntar && sessao && faltando().length && !confirm('Encerrar a sessão? O que você já marcou continua marcado.')) return;
    sessao = null; ids = new Set();
    store.set(chave(), null);
    document.body.classList.remove('sessao-on');
    $('sessao').hidden = true;
    camada.clearLayers();
    A.definirFiltro(null);
    A.map.invalidateSize({ pan: false });
    soltarTela();
  }

  // caminho e números no mapa (uma camada só, redesenhada quando a ordem muda)
  const camada = L.layerGroup().addTo(A.map);
  function desenharCaminho() {
    camada.clearLayers();
    if (!sessao) return;
    const completa = ordemAtual();
    const ordem = completa.filter((id) => !A.achado(id));
    const pts = ordem.map((id) => A.item(id)).filter(Boolean).map(({ item }) => A.toLatLng(item.x, item.y));
    if (pts.length > 1) {
      L.polyline(pts, { color: '#000', weight: 6, opacity: 0.45, interactive: false }).addTo(camada);
      L.polyline(pts, { color: A.game.accent2 || '#ff7a45', weight: 3, opacity: 0.95, dashArray: '8 6', interactive: false }).addTo(camada);
    }
    ordem.forEach((id, i) => {
      const r = A.item(id); if (!r) return;
      L.marker(A.toLatLng(r.item.x, r.item.y), {
        // mesmo número do painel (posição na lista inteira), não a posição entre os que faltam
        icon: L.divIcon({ className: `route-num${i === 0 ? ' ses-atual' : ''}`, html: `<span>${completa.indexOf(id) + 1}</span>`, iconSize: [24, 24], iconAnchor: [12, 30] }),
        zIndexOffset: 2000 - i, interactive: false, keyboard: false,
      }).addTo(camada);
    });
  }

  // centraliza o item na parte do mapa que o painel não cobre
  function centralizar(id) {
    const r = A.item(id); if (!r) return;
    A.mexeuNoMapa();
    const ll = A.toLatLng(r.item.x, r.item.y);
    const z = Math.max(A.map.getZoom(), A.map.getMaxZoom() - 2);
    A.map.setView(ll, z, { animate: false });
    const p = $('sessao').getBoundingClientRect(), mapa = A.map.getContainer().getBoundingClientRect();
    const lateral = p.width < mapa.width * 0.7; // painel de lado (computador ou celular deitado)
    const dx = lateral ? Math.max(0, mapa.right - p.left) / 2 : 0;
    const dy = lateral ? 0 : Math.max(0, mapa.bottom - p.top) / 2;
    if (dx || dy) A.map.panBy([dx, dy], { animate: false });
  }

  const mpu = () => A.game.metrosPorUnidade;
  function distTxt(a, b) {
    if (!mpu() || !a || !b) return '';
    const m = Math.hypot(a.x - b.x, a.y - b.y) * mpu();
    return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  }

  function render(centrar) {
    if (!sessao) return;
    const ordem = ordemAtual();
    const falta = ordem.filter((id) => !A.achado(id));
    const feitos = sessao.ids.length - falta.length;
    $('sesTitulo').textContent = sessao.rotulo;
    $('sesProg').textContent = `${feitos}/${sessao.ids.length}`;
    $('sesBarra').style.width = `${Math.round((feitos / sessao.ids.length) * 100)}%`;
    $('sesDesfazer').hidden = !sessao.desfazer;
    const atual = falta[0];
    if (!atual) {
      $('sesAtual').innerHTML = `<div class="ses-fim"><b>Sessão completa! 🎉</b><span>${sessao.ids.length} ${sessao.ids.length === 1 ? 'item encontrado' : 'itens encontrados'} em ${esc(sessao.rotulo)}.</span>
        <button type="button" class="ses-grande" data-ses="nova">Nova sessão</button></div>`;
      $('sesProximos').innerHTML = '';
      return;
    }
    const { item, cat } = A.item(atual);
    const anterior = sessao.ultimo && sessao.ultimo !== atual ? A.item(sessao.ultimo)?.item : null;
    const longe = distTxt(anterior, item);
    const img = item.img && /^https:\/\//.test(item.img) ? item.img : '';
    $('sesAtual').innerHTML = `
      <div class="ses-item">
        <div class="ses-num">${ordem.indexOf(atual) + 1}</div>
        <div class="ses-info">
          <div class="ses-cat"><span class="ico" style="${A.icoBg(cat)}">${A.catIco(cat)}</span>${esc(cat.name)}${item.type && item.type !== cat.name ? ` · ${esc(item.type)}` : ''}</div>
          <div class="ses-nome">${esc(item.name)}</div>
          ${longe ? `<div class="ses-dist">a ${longe} do anterior</div>` : ''}
        </div>
        ${img ? `<button type="button" class="ses-foto" data-ses="foto" aria-label="Ver foto"><img src="${esc(img)}" alt="" loading="lazy" decoding="async" onerror="this.parentNode.remove()"></button>` : ''}
      </div>
      ${item.req ? `<p class="ses-req">⚠ ${esc(item.req)}</p>` : ''}
      ${item.desc ? `<p class="ses-desc">${esc(item.desc)}</p>` : ''}
      <div class="ses-botoes">
        <button type="button" class="ses-grande ses-achei" data-ses="achei">✓ Achei</button>
        <button type="button" class="ses-grande" data-ses="pular">Pular</button>
        <button type="button" class="ses-grande" data-ses="mapa" aria-label="Centralizar no mapa">◎</button>
      </div>`;
    const lista = verTodos ? ordem : falta.slice(1, 4);
    $('sesProximos').innerHTML = (lista.length ? `<div class="ses-prox-tit">${verTodos ? 'Todos os itens' : 'Depois'}</div>` : '')
      + lista.map((id) => {
        const r = A.item(id); if (!r) return '';
        const ok = A.achado(id), pul = sessao.pulados.includes(id);
        return `<button type="button" class="ses-linha${ok ? ' ok' : ''}" data-ses="ir" data-id="${esc(id)}">
          <span class="ses-n">${ordem.indexOf(id) + 1}</span><span class="ico" style="${A.icoBg(r.cat)}">${A.catIco(r.cat)}</span>
          <span class="ses-l-nome">${esc(r.item.name)}${pul && !ok ? ' <small>(pulado)</small>' : ''}</span><span class="ses-check" data-ses="marcar" data-id="${esc(id)}" role="checkbox" aria-checked="${ok}" aria-label="Marcar como encontrado">${ok ? '✓' : ''}</span></button>`;
      }).join('')
      + `<button type="button" class="ses-mais" data-ses="todos">${verTodos ? 'Mostrar só os próximos' : `Ver a lista inteira (${sessao.ids.length})`}</button>`;
    if (centrar) centralizar(atual);
  }

  $('sessao').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ses]');
    if (!b || !sessao) return;
    const acao = b.dataset.ses;
    const atual = faltando()[0];
    if (acao === 'achei' && atual) {
      sessao.ultimo = atual; sessao.desfazer = atual;
      navigator.vibrate?.(18);
      A.alternarAchado(atual); // dispara mapa:found -> render
      const prox = faltando()[0];
      if (prox) centralizar(prox);
      return;
    }
    if (acao === 'pular' && atual) {
      sessao.pulados = sessao.pulados.filter((id) => id !== atual).concat(atual);
      salvar(); desenharCaminho(); render(true); return;
    }
    if (acao === 'mapa' && atual) { centralizar(atual); return; }
    if (acao === 'foto' && atual) { A.abrirItem(atual); return; }
    if (acao === 'todos') { verTodos = !verTodos; render(false); return; }
    if (acao === 'nova') { encerrar(false); abrirConfig(); return; }
    if (acao === 'marcar') { e.stopPropagation(); A.alternarAchado(b.dataset.id); return; }
    if (acao === 'ir') { centralizar(b.dataset.id); return; }
  });
  $('sesDesfazer').onclick = () => {
    if (!sessao?.desfazer) return;
    const id = sessao.desfazer; sessao.desfazer = null; sessao.ultimo = null;
    if (A.achado(id)) A.alternarAchado(id);
    centralizar(id);
  };
  $('sesEncerrar').onclick = () => encerrar(true);
  $('sesEditar').onclick = abrirConfig;

  document.addEventListener('mapa:found', (e) => {
    if (!sessao || !ids.has(e.detail.id)) return;
    if (!e.detail.achado && sessao.desfazer === e.detail.id) sessao.desfazer = null;
    salvar(); desenharCaminho(); render(false);
  });
  document.addEventListener('mapa:jogo', retomar);

  // ---------- tela sempre ligada durante a sessão (também no computador) ----------
  let trava = null;
  async function pedirTela() {
    if (!sessao || trava || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try { trava = await navigator.wakeLock.request('screen'); trava.addEventListener('release', () => { trava = null; }); } catch { trava = null; }
  }
  function soltarTela() { const t = trava; trava = null; t?.release().catch(() => {}); }
  document.addEventListener('visibilitychange', pedirTela);

  // ---------- entrar no modo ----------
  function retomar() {
    // trocou de jogo: some o painel da sessão anterior e volta a do jogo novo, se houver
    if (sessao) { document.body.classList.remove('sessao-on'); $('sessao').hidden = true; camada.clearLayers(); sessao = null; ids = new Set(); A.definirFiltro(null); soltarTela(); }
    const salva = A.game && store.get(chave(), null);
    if (salva && Array.isArray(salva.ids) && salva.ids.length) iniciar(salva);
  }
  function entrar() { if (sessao) render(true); else abrirConfig(); }
  $('sessaoBtn').onclick = entrar;
  document.addEventListener('mapa:sessao', entrar); // botão do menu "Mais" no celular
  if (A.game) retomar();
})();
