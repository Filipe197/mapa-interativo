// Função do Vercel: recebe "reportar erro" do mapa e abre uma issue no GitHub do projeto (lista de correções).
// O token fica só no servidor, na variável de ambiente GITHUB_TOKEN do Vercel (token "fine-grained" com permissão
// apenas de Issues: leitura e escrita, só neste repositório). Não guarda nem envia IP ou dados pessoais.
// Endereço público: /api/reportar  (POST, JSON)

const REPO = 'Filipe197/mapa-interativo';
const LIMITE_POR_HORA = 15;   // reportes por IP por hora (por instância da função)
const ORIGENS = [/^https:\/\/mapa-interativo[a-z0-9-]*\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];
const JOGOS = { gta6: 'GTA 6', rdr2: 'RDR2', zelda: 'Zelda' };
const MOTIVOS = {
  lugar: 'Está no lugar errado', 'nao-existe': 'Não existe / não está lá', categoria: 'Está na categoria errada',
  texto: 'Nome ou descrição errados', outro: 'Outro',
};
const SITE = 'https://mapa-interativo-rose.vercel.app';

const contagem = new Map(); // ip -> [timestamps] (só na memória, para o limite)
const recentes = new Map(); // assinatura -> timestamp (evita issue repetida)

const resposta = (status, corpo) => new Response(JSON.stringify(corpo), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
// o texto vai para o Markdown da issue: neutraliza menções, links automáticos e HTML
const seguro = (v) => v.replace(/[<>]/g, '').replace(/@/g, '@​').replace(/\]\(/g, '] (').replace(/`/g, "'");
const numero = (v) => (Number.isFinite(+v) ? Math.round(+v * 10) / 10 : null);

async function responder(req) {
  if (req.method !== 'POST') return resposta(405, { erro: 'Use POST.' });
  const origem = req.headers.get('origin') || '';
  if (!ORIGENS.some((re) => re.test(origem))) return resposta(403, { erro: 'Origem não permitida.' });

  const token = process.env.GITHUB_TOKEN;
  if (!token) return resposta(503, { erro: 'O envio de reportes ainda não foi configurado (falta GITHUB_TOKEN no Vercel).' });

  const ip = req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '?';
  const agora = Date.now();
  const lista = (contagem.get(ip) || []).filter((t) => agora - t < 3600_000);
  if (lista.length >= LIMITE_POR_HORA) return resposta(429, { erro: 'Muitos reportes em pouco tempo. Tente mais tarde.' });

  let d;
  try { d = await req.json(); } catch { return resposta(400, { erro: 'JSON inválido.' }); }
  if (d.mel) return resposta(200, { ok: true }); // campo invisível preenchido: robô
  const jogo = JOGOS[d.jogo] ? d.jogo : null;
  const motivo = MOTIVOS[d.motivo] ? d.motivo : null;
  const id = texto(d.id, 80);
  if (!jogo || !motivo || !/^[\w.:-]+$/.test(id)) return resposta(400, { erro: 'Reporte inválido.' });

  const assinatura = texto(d.assinatura, 700);
  for (const [k, t] of recentes) if (agora - t > 86400_000) recentes.delete(k);
  if (assinatura && recentes.has(assinatura)) return resposta(409, { erro: 'Reporte repetido.' });

  lista.push(agora); contagem.set(ip, lista);

  const nome = seguro(texto(d.nome, 120));
  const categoria = seguro(texto(d.categoria, 80));
  const tipo = seguro(texto(d.tipo, 80));
  const detalhe = seguro(texto(d.texto, 500));
  const x = numero(d.x), y = numero(d.y);
  const lx = d.lugar ? numero(d.lugar.x) : null, ly = d.lugar ? numero(d.lugar.y) : null;

  const titulo = `[${JOGOS[jogo]}] ${MOTIVOS[motivo]}: ${nome || id}`.slice(0, 200);
  const corpo = [
    `**Item:** ${nome || '(sem nome)'} (\`${id}\`)`,
    `**Categoria:** ${categoria}${tipo && tipo !== categoria ? ` · ${tipo}` : ''}`,
    `**Problema:** ${MOTIVOS[motivo]}`,
    `**Posição no mapa:** X ${x ?? '?'} · Y ${y ?? '?'} — [abrir](${SITE}/mapa.html#${jogo}/${encodeURIComponent(id)})`,
    lx != null && ly != null ? `**Lugar certo sugerido:** X ${lx} · Y ${ly}` : '',
    detalhe ? `\n**Detalhes de quem reportou:**\n> ${detalhe.replace(/\n/g, '\n> ')}` : '',
    '\n---\nEnviado pelo botão "Reportar erro" do mapa. Conferir antes de corrigir no gerador dos dados.',
  ].filter(Boolean).join('\n');

  const criar = (labels) => fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'mapa-interativo-reportar',
    },
    body: JSON.stringify(labels ? { title: titulo, body: corpo, labels } : { title: titulo, body: corpo }),
  });
  try {
    let r = await criar(['reporte', jogo]);
    if (r.status === 422 || r.status === 403) r = await criar(null); // token sem permissão para etiquetas: cria sem
    if (!r.ok) return resposta(502, { erro: `GitHub respondeu ${r.status}.` });
    if (assinatura) recentes.set(assinatura, agora);
    return resposta(200, { ok: true });
  } catch {
    return resposta(502, { erro: 'Não foi possível falar com o GitHub agora.' });
  }
}

// formato Web (Request -> Response) aceito pelas funções do Vercel
export default { fetch: responder };
