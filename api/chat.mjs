// Função do Vercel: repassa perguntas do chat do site para a API do DeepSeek.
// A chave fica só no servidor, na variável de ambiente DEEPSEEK_API_KEY do Vercel (nunca no código do site).
// Endereço público: /api/chat  (POST, JSON)

const API = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';
const MAX_MENSAGENS = 12;       // histórico enviado por pergunta
const MAX_CARACTERES = 1500;    // por mensagem
const MAX_CONTEXTO = 6000;      // dados do mapa enviados junto
const LIMITE_POR_HORA = 30;     // perguntas por IP por hora (por instância da função)
// endereço principal e prévias do projeto "mapa-interativo" no Vercel
const ORIGENS = [/^https:\/\/mapa-interativo[a-z0-9-]*\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];

const contagem = new Map(); // ip -> [timestamps]

const resposta = (status, corpo) => new Response(JSON.stringify(corpo), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

const SISTEMA = `Você é o assistente do "Mapa Interativo", um site de mapas de GTA 6, Red Dead Redemption 2 (modo história) e The Legend of Zelda: Ocarina of Time.
Responda em português do Brasil, de forma curta e prática, como um guia de jogo.
Regras:
- Use os DADOS DO MAPA enviados na mensagem quando forem relevantes: eles vêm do próprio site, com fonte e nível de confiança.
- Para citar um local dos dados, escreva o id entre colchetes duplos, por exemplo [[ossos-12]]. O site transforma isso num botão "Ver no mapa". Só use ids que aparecem nos dados.
- Não invente localizações, coordenadas, missões nem números. Se não souber ou os dados não cobrirem, diga isso claramente.
- Avise sobre requisitos (capítulo, missão, epílogo, edição do jogo) quando existirem.
- Nomes próprios do jogo (lugares, missões, personagens, veículos) ficam como no jogo, em inglês.
- No Zelda, os pontos do mapa marcam só a região (mapa esquemático): diga onde procurar dentro da região usando a descrição dos dados.
- Recuse assuntos fora de GTA 6, RDR2, Zelda: Ocarina of Time e do uso do site, com educação.`;

async function responder(req) {
  if (req.method !== 'POST') return resposta(405, { erro: 'Use POST.' });
  const origem = req.headers.get('origin') || '';
  if (!ORIGENS.some((re) => re.test(origem))) return resposta(403, { erro: 'Origem não permitida.' });

  const chave = process.env.DEEPSEEK_API_KEY;
  if (!chave) return resposta(503, { erro: 'O chat ainda não foi configurado: falta a chave DEEPSEEK_API_KEY no Vercel.' });

  // limite simples por IP (best-effort: cada instância da função tem a sua contagem)
  const ip = req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'desconhecido';
  const agora = Date.now();
  const lista = (contagem.get(ip) || []).filter((t) => agora - t < 3600_000);
  if (lista.length >= LIMITE_POR_HORA) return resposta(429, { erro: 'Muitas perguntas em pouco tempo. Tente de novo mais tarde.' });
  lista.push(agora); contagem.set(ip, lista);

  let dados;
  try { dados = await req.json(); } catch { return resposta(400, { erro: 'JSON inválido.' }); }
  const JOGOS = { rdr2: 'Red Dead Redemption 2', gta6: 'GTA 6', zelda: 'The Legend of Zelda: Ocarina of Time (remake de 2026 para Switch 2)' };
  const jogo = JOGOS[dados.jogo] || null;
  if (!jogo) return resposta(400, { erro: 'Jogo inválido.' });
  const historico = (Array.isArray(dados.mensagens) ? dados.mensagens : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_MENSAGENS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CARACTERES) }));
  if (!historico.length || historico[historico.length - 1].role !== 'user') return resposta(400, { erro: 'Envie uma pergunta.' });
  const contexto = String(dados.contexto || '').slice(0, MAX_CONTEXTO);

  const mensagens = [
    { role: 'system', content: SISTEMA },
    { role: 'system', content: `Jogo aberto no site: ${jogo}.\nDADOS DO MAPA (trechos relevantes do site; podem estar vazios):\n${contexto || '(nenhum)'}` },
    ...historico,
  ];

  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
      body: JSON.stringify({ model: MODELO, messages: mensagens, temperature: 0.4, max_tokens: 700, stream: false }),
    });
    if (!r.ok) {
      const status = r.status === 401 ? 'Chave do DeepSeek inválida.' : r.status === 402 ? 'Saldo do DeepSeek esgotado.' : `Erro do DeepSeek (${r.status}).`;
      return resposta(502, { erro: status });
    }
    const j = await r.json();
    const texto = j.choices?.[0]?.message?.content?.trim();
    if (!texto) return resposta(502, { erro: 'Resposta vazia do DeepSeek.' });
    return resposta(200, { resposta: texto });
  } catch {
    return resposta(502, { erro: 'Não foi possível falar com o DeepSeek agora.' });
  }
}

// formato Web (Request -> Response) aceito pelas funções do Vercel
export default { fetch: responder };
