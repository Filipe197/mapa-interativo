/* Atualização automática: confere se saiu uma versão nova do site (versao.json, trocado a cada publicação)
   e recarrega a página sozinha. Assim o app aberto ou instalado no celular não fica preso na versão antiga.
   - Ao voltar para o app/aba: se há versão nova, recarrega na hora (o endereço com # é mantido).
   - Com a página aberta na frente: confere a cada 5 minutos e mostra um aviso com botão "Atualizar".
     Se a pessoa não clicar, atualiza na próxima vez que voltar para o app. */
(function () {
  'use strict';
  if (!/^https?:$/.test(location.protocol)) return;
  let base = null;      // versão de quando a página abriu
  let nova = false;
  let aviso = null;

  async function versaoNoServidor() {
    try {
      const r = await fetch('versao.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return null;
      return String((await r.json()).v || '');
    } catch { return null; }
  }
  function recarregar() {
    navigator.serviceWorker?.getRegistration?.().then((reg) => reg && reg.update()).catch(() => {});
    location.reload();
  }
  function mostrarAviso() {
    if (aviso) return;
    aviso = document.createElement('div');
    aviso.setAttribute('role', 'status');
    aviso.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:100000;'
      + 'display:flex;align-items:center;gap:12px;background:#12141a;color:#e9ecf2;border:1px solid #e8542f;border-radius:12px;'
      + 'padding:10px 12px 10px 16px;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:calc(100% - 32px)';
    aviso.innerHTML = '<span>Saiu uma versão nova do site.</span>';
    const b = document.createElement('button');
    b.textContent = 'Atualizar';
    b.style.cssText = 'background:#e8542f;color:#fff;border:0;border-radius:8px;padding:7px 14px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer';
    b.onclick = recarregar;
    aviso.appendChild(b);
    document.body.appendChild(aviso);
  }
  async function conferir(voltando) {
    const v = await versaoNoServidor();
    if (!v) return;
    if (base === null) { base = v; return; }
    if (v === base) return;
    nova = true;
    // voltando para o app, nada está em andamento: recarrega direto. Usando a página: só avisa.
    if (voltando) recarregar(); else mostrarAviso();
  }

  conferir(false);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (nova) recarregar(); else conferir(true);
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) conferir(true); });
  setInterval(() => { if (document.visibilityState === 'visible') conferir(false); }, 5 * 60 * 1000);
})();
