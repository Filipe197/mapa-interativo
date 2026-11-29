# Mapa Interativo — GTA 6 e Red Dead Redemption 2

Site estático (HTML + JavaScript + Leaflet). Para abrir:

```powershell
python -m http.server 8765 --directory "C:\Users\filip\OneDrive\Documentos\MapaInterativo"
```

Depois acesse http://localhost:8765.

## Funções
- **Progresso:** marque itens como encontrados. Fica salvo no navegador.
- **💾 Backup:** baixe um arquivo ou gere um código para levar o progresso, as anotações e os seus locais para outro aparelho.
- **🔗 Link do local:** cada balão tem um botão que copia um link direto (ex.: `#rdr2/ossos-12`).
- **Filtro de confiança:** mostra todos os dados, só os do jogo e verificados, ou só os verificados.
- **📝 Anotações:** escreva no balão de qualquer item. A anotação vale também para a busca.
- **📍 Perto daqui:** toque no mapa, ou use o botão direito, para listar os itens não encontrados mais próximos.
- **🧭 Rota de coleta:** no botão da categoria. Traça a ordem mais curta pelos itens que faltam, a partir do
  centro do mapa ou do último ponto de "Perto daqui".
- **▶ Modo sessão ("segunda tela", `sessao.js`):** escolha a região (distrito do GTA 6, ou "o que está na tela" em qualquer jogo), as categorias e o tamanho; o site monta a lista na ordem do caminho e mostra um item por vez com botões grandes (Achei, Pular, Desfazer), a tela sempre ligada e o mapa centralizado no próximo item. A sessão fica salva no aparelho (`mapa:<jogo>:sessao`) e volta ao reabrir o app.
- **⚑ Reportar erro (`reportar.js` + `api/reportar.mjs`):** botão na ficha de cada local (lugar errado — com marcação do lugar certo no mapa —, não existe, categoria ou texto errados). Vira uma issue com a etiqueta `reporte` no GitHub do projeto, para conferir antes de corrigir no gerador. Sem internet, fica numa fila no aparelho e é enviado depois. Precisa da variável `GITHUB_TOKEN` no Vercel: token *fine-grained* do GitHub, só do repositório `mapa-interativo`, com permissão **Issues: Read and write**.
- **Tipo de mapa (GTA 6):** botão de camadas no topo (no celular: Mais → Tipo de mapa) abre um painel com miniaturas: Dia e Noite (Open GTA 6 Map) e **Oficial** (mapa do jogo remontado pelo gtadb.org, com relevo e prédios, nítido até o nível 6). Os três usam a mesma grade de blocos, então os locais ficam no mesmo lugar em todos. Miniaturas: `python ferramentas/miniaturas.py`; blocos do Oficial: `python ferramentas/mapa-oficial-gta6.py`.
- **🌙 Estilo do mapa (RDR2):** o botão alterna Detalhado e Escuro (blocos "darkmode").
- **Distritos (GTA 6):** contornos aproximados dos bairros. Clique num distrito para ver o progresso dele.
- **RDR2 extra:** 29 tipos de ervas (533 pontos) e habitats de 97 espécies (576 pontos). Começam ocultos.
- **📰 Blog:** posts com capa, subtítulos, imagens, fontes e botões "Ver no mapa". Os textos ficam em `dados/blog.js`
  (formato explicado no topo do arquivo); as capas são recortes do mapa gerados por `python ferramentas/gerar-capas.py`.
- **📊 Painel 100%:** progresso por categoria e por distrito (GTA 6), com ordenação e atalhos "SÓ" e rota.
- **Desenhos do RDR2:** os balões de animais, peixes e ervas mostram as ilustrações do compêndio do jogo (RDOMap, domínio público), em `imagens/rdr2/`.
- **⚠ Requisitos:** o balão mostra "Antes de ir" quando o item tem pré-requisito. No RDR2, as missões vêm da
  Red Dead Wiki (lendários, ossos, entalhes, peixes lendários, exóticos, túmulos), e itens em New Austin são marcados
  como "só no epílogo" (contorno da região no `gerar-rdr2.js`). No GTA 6, são frases da descrição que falam de
  capítulo, missão, edição ou de algo perdível.
- **💬 Chat com IA (DeepSeek):** responde dúvidas usando os dados do mapa e cria botões "Ver no mapa". A chave fica só
  no Vercel, na variável de ambiente `DEEPSEEK_API_KEY`, e é lida pela função `api/chat.mjs`. Ela
  aceita só pedidos vindos do site, com limite de 30 perguntas por hora por IP e respostas de até 700 tokens.
  Localmente (python http.server) o chat não funciona; só no site publicado.
- **Aplicativo:** dá para instalar no celular ou no PC pela opção "Instalar" do navegador. O mapa já visto funciona sem internet.
  **Atualização automática:** a cada commit, o gancho `ferramentas/pre-commit` (instalado em `.git/hooks/`) troca `versao.json` e a
  `VERSAO` do `sw.js`. O `auto-atualizar.js` confere essa versão ao abrir, ao voltar para o app e a cada 5 minutos: se mudou, a página
  recarrega sozinha (ou mostra "Atualizar" se a pessoa está usando). Depois de clonar o projeto de novo: `cp ferramentas/pre-commit .git/hooks/`.

## De onde vêm os dados

Nenhum dado de exemplo: só entra no mapa o que tem fonte. Cada categoria mostra um selo:

| Selo | Significado |
|---|---|
| ✔✔ Verificado | Duas fontes independentes concordam |
| ✔ Dado do jogo | Extraído dos arquivos do jogo (fonte única) |
| 📷 Comunidade com prova | Registro da comunidade com captura de tela do jogo ou fonte citada |

### GTA 6 — 1.475 locais com prova (+ 4.367 não confirmados, opcionais)
- Dados e mapa-base: [Open GTA 6 Map](https://github.com/fbritoferreira/gta6), licença
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Commit em `ferramentas/gta6-dados/COMMIT.txt`.
- **Alterações feitas aqui:** cada local é marcado com ou sem prova (captura de tela do jogo ou fonte citada).
  O interruptor **"Incluir sem prova"** vem ligado e mostra também os 4.367
  registros não confirmados, com contorno tracejado, "?" na lista e aviso no balão. Os nomes das categorias foram traduzidos.
- As capturas de tela carregam do repositório do projeto, na mesma versão dos dados (precisa de internet).

### Red Dead Redemption 2 — 1.767 locais do modo história
- Dados e blocos do mapa: [RDOMap](https://github.com/jeanropke/RDOMap), licença Unlicense, extraídos do jogo.
  Arte do mapa detalhado: RDR2Map. Commit em `ferramentas/rdomap-dados/COMMIT.txt`.
- **Verificados (130):**
  - Ossos, apanhadores de sonhos, rochas entalhadas e túmulos: posições comparadas com os ícones do mapa do jogo.
    Todos batem; o gerador refaz essa checagem.
  - Lojas: existência no modo história conferida na [Red Dead Wiki](https://reddead.fandom.com) em 27/11/2026.
    Ficaram de fora: o correio de Armadillo (só existe no Online), o caçador de Cholla Springs,
    alfaiates, fotógrafos, loja de iscas e guarda-roupas.
- **Do jogo, fonte única (1.637):** ervas, habitats de animais, animais e peixes lendários, orquídeas, ovos de jacaré, baús, tocas de lagostim,
  cidades e rótulos do mapa (esconderijos, propriedades, pontos de referência, cabanas, mistérios).
- Não entram, por falta de fonte aberta confiável: cartas de cigarro, mapas de tesouro, bancos e roubos.

A arte, os nomes e as capturas dos jogos pertencem à Rockstar Games. O projeto é para uso pessoal.

## Tradução
- **GTA 6:** os tipos de local estão em `ferramentas/gta6-dados/tipos-pt.json` e as descrições em `ferramentas/gta6-dados/descricoes-pt.json`
  (texto em inglês -> português, traduzidas por IA em 27/11/2026). Os termos genéricos no início dos nomes
  ("ATM", "Meteorite", "... card") são traduzidos pelo gerador, e o nome original aparece no balão como "No jogo: ..."
  e também vale na busca. Nomes próprios do jogo continuam em inglês.
- Se a fonte ganhar descrições novas, elas aparecem em inglês até serem traduzidas e acrescentadas ao `descricoes-pt.json`.
- **RDR2:** rótulos descritivos (mistérios, cabanas, outros locais) são traduzidos no `gerar-rdr2.js` (`LABEL_PT`).

## Atualizar os dados

1. Baixe versões novas dos JSON das fontes para `ferramentas/gta6-dados/` e `ferramentas/rdomap-dados/`,
   e atualize o `COMMIT.txt` de cada pasta.
2. Rode os geradores:

```powershell
node ferramentas/gerar-gta6.js
node ferramentas/gerar-rdr2.js
```

Os arquivos `dados/gta6.js` e `dados/rdr2.js` são gerados: edite os geradores, não esses arquivos.

**Organização das categorias do GTA 6:** a fonte às vezes cadastra o mesmo tipo de coisa em categorias diferentes
(ex.: caixas eletrônicos em "shop" e em "bank"; flamingos de cocaína em "package"). O `gerar-gta6.js` corrige isso
com a lista `MOVER` (por tipo ou por nome), e `DIVIDIR_OUTROS` separa a categoria "other". Depois de atualizar os
dados, confira se algum tipo apareceu em mais de uma categoria e acrescente a regra. Os ids não mudam, então o
progresso marcado continua valendo.

## Estrutura
- `index.html`: página inicial do portal. Links antigos com `#` (ex.: `/#gta6`) são levados para o mapa.
- `mapa.html`, `style.css`, `app.js`: o mapa interativo (e o blog, em `mapa.html#blog`).
- `checklist.html`: checklists de 100% por jogo. Usa o mesmo progresso do mapa (`mapa:<jogo>:found` no navegador).
- `fichas.html`: fichas de veículos e armas do GTA VI, montadas a partir dos locais do Open GTA 6 Map
  (sem estatísticas, que a fonte não tem). Rotas: `#f/<ficha>` e `#comparar/a,b,c`.
- `animais.html`: animais do GTA VI (categorias "Caça" e "Pontos de pesca"; as espécies de cada ponto de caça estão
  listadas à mão em `ESPECIES`, tiradas das descrições) e do RDR2 (habitats e lendários). Rotas: `#gta6/a/<animal>`, `#rdr2/a/<animal>`.
- `gta6.html`: "Tudo sobre GTA VI". Texto escrito à mão com fontes no fim da página (mude a data "Atualizado em"
  ao revisar); a parte "O mapa em números" é calculada dos dados e se atualiza sozinha.
- `portal.js`, `portal.css`: cabeçalho, rodapé, progresso e estilo comuns às páginas fora do mapa.
- `vendor/`: Leaflet 1.9.4 e Leaflet.markercluster 1.5.3 (cópia local, licenças BSD-2 e MIT).
- `mapas/gta6-tiles/`, `mapas/gta6-tiles-noite/`, `mapas/gta6-oficial/`, `mapas/rdr2-tiles/`, `mapas/rdr2-tiles-escuro/`: blocos dos mapas. `mapas/miniaturas/`: miniaturas do painel Tipo de mapa.
- `manifest.webmanifest`, `sw.js`, `icones/`: aplicativo instalável e cache offline.
- `mapas/gta6.jpg`: pôster oficial da Rockstar. Não é usado no site, porque não alinha com os dados.
- `dados/`: dados gerados.
- `ferramentas/`: geradores e dados brutos das fontes.

## Atualização automática
- Uma tarefa do Agendador de Tarefas do Windows ("Mapa Interativo - atualizar dados") roda todo dia às 9h, ou assim
  que o PC ligar, se estava desligado nesse horário. Ela executa `ferramentastualizar.ps1`.
- O script verifica se o Open GTA 6 Map ou o RDOMap mudaram. Se mudaram, baixa os dados novos, confere se o JSON está
  válido, gera os arquivos do site, baixa desenhos novos do RDR2, atualiza a versão do cache e publica no Vercel (via GitHub).
  Se a checagem cruzada do RDR2 falhar ou algo der erro, nada é publicado.
- Registro de cada execução: `ferramentastualizacao.log`.
- Rodar na mão: `powershell -ExecutionPolicy Bypass -File ferramentastualizar.ps1` (opções `-Forcar` e `-SemPublicar`).
- Desligar: abra o Agendador de Tarefas e desative ou exclua a tarefa, ou rode
  `Unregister-ScheduledTask -TaskName "Mapa Interativo - atualizar dados"`.
- Não é automático: descrições novas do GTA 6 aparecem em inglês até serem traduzidas, e os blocos do mapa não são
  rebaixados.

## Publicação
- Hospedagem: Vercel (plano Hobby, até 100 publicações por dia), ligado a um repositório privado no GitHub.
  Cada `git push` na branch `main` publica sozinho. Fora do Google: `noindex` (em `vercel.json`) e `robots.txt`.
- Endereço: https://mapa-interativo.vercel.app (confira o endereço exato no painel do Vercel).
- Não dá para publicar com `vercel deploy` direto do PC: no plano grátis o envio pela linha de comando aceita até
  100 MB, e os blocos dos mapas têm cerca de 370 MB. Por isso a publicação passa pelo GitHub.
- Para republicar depois de mudar algo, rode na pasta do projeto (a versão muda sozinha):

```powershell
powershell -ExecutionPolicy Bypass -File ferramentas\publicar.ps1
```

O script faz commit de tudo e envia ao GitHub. O que fica fora do site publicado (`ferramentas/`, pôster, prévias,
LEIA-ME) está em `.vercelignore`; o que fica fora até do GitHub, em `.gitignore`.
- Cabeçalhos (cache dos mapas por 30 dias, `noindex`, etc.) ficam em `vercel.json`.
- As pastas `netlify/`, `.netlify/` e o arquivo `_headers` são da hospedagem antiga e podem ser apagados.

## Zelda: Ocarina of Time (remake de 2026, Switch 2)

- **Lista:** OoT Randomizer (MIT), `ferramentas/zelda-dados/LocationList.py` — só a versão normal (sem Master Quest).
  Totais conferidos na Zelda Wiki: 100 Skulltulas, 36 Pedaços de Coração, 12 músicas, 6 Grandes Fadas, 8 Recipientes, 4 garrafas.
- **Mapa e ícones:** oficiais do remake, baixados da Zelda Wiki ("OoTNS2 Map of Hyrule" → `mapas/zelda-hyrule-oficial.jpg`; ícones do mapa do jogo → `imagens/zelda/`).
  A posição de cada região fica em `ferramentas/zelda-regioes.json`. Cada ponto marca a **região**; a descrição diz onde procurar (confiança "📋 Lista do jogo · posição por região").
- **Gerar de novo:** `node ferramentas/gerar-zelda.js` (o gerador para com erro se algum total não bater ou faltar tradução).
- Quando surgir uma fonte aberta com posições exatas do remake, dá para trocar os pontos por região por posições exatas.
