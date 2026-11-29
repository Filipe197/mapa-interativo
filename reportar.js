/* Reportar erro num local: "está no lugar errado", "não existe", categoria ou texto errados.
   O reporte vai para /api/reportar, que abre uma issue no GitHub do projeto (lista de correções para conferir).
   Sem internet, ou se o envio falhar, fica numa fila no aparelho e é enviado sozinho depois.
   Usa a interface window.mapaApp de app.js e o evento mapa:reportar. */
(function () {
  'use strict';
  const A = window.mapaApp;
  if (!A) return;
  const $ = (id) => document.getElementById(id);
  const { esc, store, PREFIX, toast } = A;
  const FILA = PREFIX + 'reportes:fila';
  const ENVIADOS = PREFIX + 'reportes:enviados'; // evita mandar o mesmo reporte duas vezes
  const MAX_FILA = 40;

  let alvo = null;     // { jogo, id }
  let lugar = null;    // { x, y } lugar certo marcado no mapa
  let marcando = false;

  function abrir(id) {
    const r = A.item(id);
    if (!r) return;
    alvo = { jogo: A.game.id, id };
    lugar = null;
    const f = $('repDialog').querySelector('form');
    f.reset();
    $('repItem').innerHTML = `<b>${esc(r.item.name)}</b><br>${esc(r.cat.name)}${r.item.type && r.item.type !== r.cat.name ? ' · ' + esc(r.item.type) : ''}`;
    atualizarLugar();
    A.fecharPaineis();
    $('repDialog').showModal();
  }
  function atualizarLugar() {
    const motivo = $('repDialog').querySelector('input[name="motivo"]:checked')?.value;
    $('repLugar').hidden = motivo !== 'lugar';
    $('repLugarInfo').textContent = lugar ? `Marcado: X ${lugar.x} · Y ${lugar.y}` : '';
    $('repMarcar').textContent = lugar ? '📍 Marcar de novo' : '📍 Marcar o lugar certo no mapa';
  }
  $('repMotivos').addEventListener('change', atualizarLugar);

  // marcar o lugar certo: fecha a janela, espera um toque no mapa e volta com a posição
  $('repMarcar').onclick = () => {
    marcando = true;
    $('repDialog').close();
    $('repMarcando').hidden = false;
    document.body.classList.add('rep-marcando-on');
    const r = A.item(alvo.id);
    if (r) A.map.setView(A.toLatLng(r.item.x, r.item.y), Math.max(A.map.getZoom(), A.map.getMaxZoom() - 2), { animate: false });
  };
  function pararMarcar(reabrir) {
    marcando = false;
    $('repMarcando').hidden = true;
    document.body.classList.remove('rep-marcando-on');
    if (reabrir) { atualizarLugar(); $('repDialog').showModal(); }
  }
  A.map.on('click', (e) => {
    if (!marcando) return;
    lugar = A.toXY(e.latlng);
    pararMarcar(true);
  });
  $('repMarcandoSair').onclick = () => pararMarcar(true);
  $('repCancelar').onclick = () => $('repDialog').close();

  $('repDialog').querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!alvo) return;
    const motivo = $('repDialog').querySelector('input[name="motivo"]:checked')?.value;
    const r = A.item(alvo.id);
    if (!motivo || !r) return;
    const texto = $('repTexto').value.trim().slice(0, 500);
    const assinatura = `${alvo.jogo}|${alvo.id}|${motivo}|${texto}|${lugar ? lugar.x + ',' + lugar.y : ''}`;
    const enviados = store.get(ENVIADOS, []);
    if (enviados.includes(assinatura)) { $('repDialog').close(); toast('Esse reporte já foi enviado. Obrigado!'); return; }
    const rep = {
      jogo: alvo.jogo, id: alvo.id, nome: r.item.name, categoria: r.cat.name, tipo: r.item.type || '',
      x: Math.round(r.item.x * 10) / 10, y: Math.round(r.item.y * 10) / 10,
      motivo, texto, lugar, mel: $('repMel').value, assinatura, quando: new Date().toISOString(),
    };
    const fila = store.get(FILA, []).filter((f) => f.assinatura !== assinatura);
    fila.push(rep);
    store.set(FILA, fila.slice(-MAX_FILA));
    $('repDialog').close();
    enviarFila(true);
  });

  // envia o que estiver na fila (um por vez); o que falhar continua lá para a próxima tentativa
  let enviando = false;
  async function enviarFila(avisar) {
    if (enviando) return;
    const fila = store.get(FILA, []);
    if (!fila.length) return;
    if (!navigator.onLine) { if (avisar) toast('Sem internet: o reporte fica guardado e é enviado quando a conexão voltar.'); return; }
    enviando = true;
    let ok = 0, guardado = false;
    try {
      for (const rep of fila) {
        let res = null;
        try {
          res = await fetch('/api/reportar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rep) });
        } catch { guardado = true; break; } // sem rede: tenta depois
        if (res.ok || res.status === 400 || res.status === 409) { // aceito, inválido ou repetido: sai da fila
          const resto = store.get(FILA, []).filter((f) => f.assinatura !== rep.assinatura);
          store.set(FILA, resto);
          if (res.ok || res.status === 409) {
            ok++;
            store.set(ENVIADOS, store.get(ENVIADOS, []).concat(rep.assinatura).slice(-200));
          }
        } else { guardado = true; break; } // servidor fora do ar ou ainda sem configuração: tenta depois
      }
    } finally { enviando = false; }
    if (avisar) toast(ok ? 'Reporte enviado. Obrigado! Ele vai ser conferido antes de mudar o mapa.'
      : guardado ? 'Reporte guardado: vai ser enviado automaticamente mais tarde.' : 'Não foi possível enviar o reporte.');
  }
  window.addEventListener('online', () => enviarFila(false));
  setTimeout(() => enviarFila(false), 4000);

  document.addEventListener('mapa:reportar', (e) => abrir(e.detail.id));
})();
