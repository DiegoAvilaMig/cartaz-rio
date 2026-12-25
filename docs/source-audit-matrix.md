# Matriz de Auditoria de Fontes — Cartaz Rio (Claro & Petrobras · RJ)

> Diagnóstico ao vivo realizado em **25/12/2026** (testado localmente no Brasil e comparado contra a execução real do Railway em `ams` / Europa). Nenhum bloqueio WAF/CAPTCHA é burlado — bloqueios são registrados com transparência e compensados por fontes oficiais e portais abertos.

---

## 1. Bilheterias (varredura + verificação de patrocínio)

| Fonte | URL / Endpoint | Método | Paginação / Janela | Rate-limit / WAF / Geo | Status Local (BR) | Status Railway (`ams`) | Decisão no Motor |
|---|---|---|---|---|---|---|---|
| **Sympla** | `https://www.sympla.com.br/eventos?s=<termo>` + `/eventos/rio-de-janeiro-rj/{categoria}` | HTML + parse de página de evento | Múltiplas buscas por marca e palcos RJ (`petrobras`, `petrobras futuros`, `claro clube`, `jockey club`, `marina da gloria`, `fundicao progresso`) + listagens RJ (90+ dias) | Moderado; rota `/eventos/rio-de-janeiro-rj?s=...` ignora `?s=` (bug corrigido usando `/eventos?s=...`) | **200 OK** (encontrou *Festival Brasilidades & Futuros Música* jan/2027) | **200 OK** (requer timeout 12s + filtro RJ) | **Ativo** (`sympla-rj`) |
| **Sympla Bileto** | `https://site.bileto.sympla.com.br/teatrorivalpetrobras/` e `https://bileto.sympla.com.br/event/<id>` | SPA (Next/React) sem SSR dos dados do evento; links coletados via site oficial do espaço | Todos os 23 eventos futuros listados em `teatrorivalpetrobras.com.br` | Baixo na listagem do teatro; SPA vazia no HTML cru do Bileto | **200 OK** (via cards do Teatro Rival) | **200 OK** (via cards do Teatro Rival) | **Ativo via `teatro-rival`** (extrai 23 cards com link direto Bileto) |
| **Shotgun** | `https://shotgun.live/pt-br/cities/rio-de-janeiro` e `https://smartboard-api.shotgun.live/...` | HTML / JSON-LD (API antiga retorna `410 Gone`) | — | **Alto — Vercel Security Checkpoint (`HTTP 429`)** em requisições HTTP automatizadas | **429 Bloqueado (WAF)** | **429 Bloqueado (WAF)** | **Monitorado honestamente (`status: blocked`)**, sem burlar WAF; eventos com ingressos Shotgun (ex.: CasaBloco 2027) são capturados via Sopa Cultural, ABIH-RJ, SALIC e site oficial |
| **Uhuu** | `https://uhuu.com/sitemap.xml` + links `uhuu.com/evento/rj/rio-de-janeiro/...` via `teatroclaromaisrj.com.br` | HTML + OpenGraph | 90–180 dias (toda grade aberta do Teatro Claro MAIS RJ) | Geo-sensível / timeout a partir da Europa (`ams`) | **200 OK** (13+ espetáculos) | **`teatroclaromaisrj` 200 OK; `uhuu.com` timeout/erro em `ams` (13/13)** | **Ativo (`teatro-claro`)** — reporta explicitamente `status: error` quando Uhuu bloqueia/expira em `ams` (sem falha silenciosa); catálogo base preserva a grade confirmada do Teatro Claro MAIS RJ |
| **Ingresso.com** | `https://api-content.ingresso.com/v0/events/city/2` | API REST JSON | Catálogo completo em cartaz/pré-estreia RJ (sem limite de 60) | Baixo | **200 OK** (~167 KB JSON) | **200 OK** | **Ativo** (`ingresso-rj`), cruzado com SALIC + SPC 2026 |
| **Eventim** | `https://www.eventim.com.br/` + Google News RSS index | HTML protegido / RSS público | 90–240 dias via índice público | WAF / URL de cidade alterada (`404`) | **404 direto / 200 via RSS** | **200 via RSS** | **Ativo via índice público (`bilheterias-br-index`)** |
| **Ticketmaster BR** | `https://www.ticketmaster.com.br/` + Google News RSS | SPA + índice público | 90–240 dias | SPA sem JSON-LD no HTML inicial | **200 SPA vazia / 200 RSS** | **200 via RSS** | **Ativo via `bilheterias-br-index`** |
| **Ingresse** | `https://www.ingresse.com/rio-de-janeiro` (`event-api.ingresse.com` DNS falhou) + RSS | SPA + índice público | 90–240 dias | API pública descontinuada (`fetch failed`); página web SPA | **200 SPA / 200 RSS** | **200 via RSS** | **Ativo via `bilheterias-br-index`** |
| **Fever** | `https://feverup.com/pt/rio-de-janeiro` | HTML SSR (~1 MB) + RSS | 90+ dias | Moderado | **200 OK** | **200 OK** | **Ativo via `bilheterias-br-index`** (varredura direta + índice) |
| **ElevenTickets** | `https://www.eleventickets.com/` | HTML c/ JSON-LD + RSS | 90+ dias | Baixo | **200 OK** | **200 OK** | **Ativo via `bilheterias-br-index`** |
| **Bilheteria Digital** | `https://www.bilheteriadigital.com/` | HTML (~163 KB) + RSS | 90+ dias | Baixo | **200 OK** | **200 OK** | **Ativo via `bilheterias-br-index`** |
| **Guichê Web** | `https://www.guicheweb.com.br/` | HTML + RSS | 90+ dias | Baixo | **200 OK** | **200 OK** | **Ativo via `bilheterias-br-index`** |
| **BlueTicket** | `https://www.blueticket.com.br/` | SPA leve + RSS | 90+ dias | Baixo | **200 SPA / 200 RSS** | **200 via RSS** | **Ativo via `bilheterias-br-index`** |

---

## 2. Documentos Oficiais e Leis de Incentivo

| Fonte | URL / Endpoint | Método | Paginação / Janela | Rate-limit / WAF / Geo | Status Local (BR) | Status Railway (`ams`) | Decisão no Motor |
|---|---|---|---|---|---|---|---|
| **Lei Rouanet — SALIC (Doações por CNPJ)** | `https://api.salic.cultura.gov.br/api/v1/incentivadores/33000167000101/doacoes` (Petrobras) e `40432544000147` / `40432544010100` (Claro) | API REST JSON oficial MinC | **Paginação completa da cauda recente** (`offset=11400..fim`, `limit=100` para Petrobras = 664 recibos / 280 PRONACs desde out/2025 até 23/12/2026; `offset=0` para 100% das doações Claro) + top 100 projetos `UF=RJ&ano_projeto=25,26&sort=valor_captado:desc` | Cloudflare WAF geo-bloqueia IPs europeus (`ams`) com `HTTP 403` | **200 OK** (encontrou CasaBloco 2026 PRONAC 256201 R$ 3,5M, Circuito Estação PRONAC 2516009, Clássicos do Brasil 261911, Trem do Samba 262728, HACKTUDO 255624) | **403 Bloqueado (Cloudflare WAF em `ams`)** | **Ativo — Fase 1 (`salic-rouanet`)**: reporta `blocked (403)` honestamente em `ams` e usa snapshot oficial SALIC (266 PRONACs reais) persistido em `/data/salic-index-cache.json` para cruzamento |
| **Dados Abertos Cultura (CKAN)** | `https://dados.cultura.gov.br/api/3/action/package_show?id=incentivos-da-lei-rouanet` | API CKAN | Aponta para os mesmos endpoints da API SALIC v1 (não oferece dump CSV atualizado) | Baixo | **200 OK** (metadados) | **200 OK** | Documentado; coleta usa diretamente a API SALIC v1 oficial |
| **Seleção Petrobras Cultural 2026 (PDF oficial)** | `https://petrobras.com.br/cultural/selecoes-publicas-culturais` + PDF `SPC2026+-+PDF+de+divulga%C3%A7%C3%A3o+dos+selecionados.pdf` (25 págs, 140 projetos) | Extração estruturada do PDF oficial + verificação diária da página de editais | Vigência a partir de maio/2027 (todos os 14 projetos com origem no RJ + projetos nacionais com atividades previstas no RJ) | Geo-bloqueio EU (`HTTP 403` em `petrobras.com.br` a partir de `ams`) | **200 OK** (PDF 865 KB extraído integralmente) | **403 Geo-bloqueado (índice SPC 2026 preservado com aviso explícito)** | **Ativo — Fase 1 (`spc-petrobras`)**, alimenta índice de cruzamento (`Fundição Progresso`, `Cia. dos Atores`, `Casa Escrevivência`, `Cordel do Fogo Encantado`, etc.) |
| **ICMS Cultural RJ (SECEC-RJ / Desenvolve Cultura)** | `https://cultura.rj.gov.br/wp-json/wp/v2/posts` + Google News RSS (DO-RJ / ICMS-RJ) | WP-JSON + RSS | 180–240 dias (não há CSV/XLSX aberto na página da SECEC-RJ; homologações saem no DO-RJ) | Baixo | **200 OK** | **200 OK** | **Ativo (`leis-incentivo-rj`)** |
| **ISS Cultural Rio (SMC-Rio)** | `https://cultura.prefeitura.rio/wp-json/wp/v2/posts` (`401`) + Google News RSS (SMC-Rio / ISS Cultural) | RSS público (WP-JSON bloqueado por auth `401`) | 180–240 dias | `401` na API REST da SMC-Rio | **401 API / 200 RSS** | **200 via RSS** | **Ativo via `leis-incentivo-rj`** com diagnóstico transparente |

---

## 3. Canais Oficiais das Empresas e Espaços Fixos (RJ)

| Fonte | URL / Endpoint | Método | Janela | Status Local (BR) | Status Railway (`ams`) | Decisão no Motor |
|---|---|---|---|---|---|---|
| **Teatro Rival Petrobras** | `https://teatrorivalpetrobras.com.br/` (cards Elementor + links `bileto.sympla.com.br/event/...`) | HTML Elementor + fallback WP-JSON | 90+ dias (23 shows ao vivo encontrados!) | **200 OK** (23 shows) | **200 OK** | **Ativo (`teatro-rival`)** — parser corrigido |
| **Teatro Claro MAIS RJ** | `https://teatroclaromaisrj.com.br/` + `uhuu.com` | HTML + OpenGraph Uhuu | 90–180 dias | **200 OK** | `teatroclaromaisrj` **200 OK**; `uhuu.com` **timeout/erro em `ams`** | **Ativo (`teatro-claro`)** com diagnóstico explícito em `ams` |
| **Petrobras Futuros** | `https://petrobrasfuturos.com.br/wp-json/wp/v2/programacao?per_page=24` + detalhe HTML | WP-JSON + HTML | 90+ dias | **200 OK** | **200 OK** | **Ativo (`petrobras-futuros`)** — extrai datas reais da página de detalhe ancoradas na data de publicação |
| **MAM Rio – Espaço Petrobras** | `https://mam.rio/wp-json/wp/v2/posts?per_page=30` | WP-JSON | 90+ dias | **200 OK** | **200 OK** | **Ativo (`mam-rio`)** |
| **Orquestra Petrobras Sinfônica (OPES)** | `https://petrobrasinfonica.com.br/programacao/` | HTML (`/programacao/`) | 90+ dias | **200 OK** (*Baile Sinfônico no Rio Réveillon 31/12*) | **Inacessível (`fetch failed` / geo-bloqueio em `ams`)** | **Ativo (`opes`)** — reporta erro explicitamente em `ams` |
| **Theatro Municipal RJ** | `https://theatromunicipal.rj.gov.br/` + `/programacao/` | HTML | 90+ dias | **200 OK** | **200 OK** | **Ativo (`theatro-municipal`)** |
| **Sala Cecília Meireles** | `https://salaceciliameireles.rj.gov.br/wp-json/wp/v2/concertos?per_page=25` | WP-JSON | 90+ dias (em recesso dez/2026) | **200 OK** | **200 OK** | **Ativo (`sala-cecilia`)** |
| **Teatro Poeira / Poeirinha** | `https://www.teatropoeira.com.br/` | HTML | 90+ dias | **200 OK** | **200 OK** | **Ativo (`teatro-poeira`)** |
| **Petrobras Cultural & Agência Petrobras** | `https://petrobras.com.br/cultural` + `https://agencia.petrobras.com.br/` + Google News RSS | HTML + RSS | 180–240 dias | **200 OK** | **403 Geo-bloqueado (coberto via Google News RSS)** | **Ativo (`empresas-oficiais`)** |
| **Claro Clube / Música / Verão / Imprensa / Instituto** | `https://claro.com.br/claro-clube` + RSS (`imprensa.claro.com.br` timeout; `institutoclaro.org.br/wp-json` 401) | HTML + Google News RSS | 180–240 dias | `claro.com.br` **200**, `imprensa` timeout, `instituto` **401** | **200 via RSS** | **Ativo (`empresas-oficiais`)** |

---

## 4. Portais Culturais e Agendas do Rio de Janeiro

| Fonte | URL / Endpoint | Método | Paginação / Janela | Rate-limit / WAF / Geo | Status Local (BR) | Status Railway (`ams`) | Decisão no Motor |
|---|---|---|---|---|---|---|---|
| **Sopa Cultural** | `https://sopacultural.com/wp-json/wp/v2/posts` | WP-JSON (busca por marcas + palcos/festivais RJ) | 90–180 dias | WAF bloqueia IPs europeus (`ams`) | **200 OK** (**trouxe CasaBloco 2027 com BaianaSystem em 16/01 e links Shotgun!**) | **Bloqueado (WAF em `ams`)** | **Ativo (`portais-culturais-rj`)**; reportado explicitamente em `ams` e compensado por **ABIH-RJ** + **Veja Rio** + **Mapa dos Festivais** (todos 200 OK em `ams`) |
| **ABIH-RJ / HotéisRIO** | `https://abihrj.com.br/wp-json/wp/v2/posts` | WP-JSON (agenda de turismo/eventos RJ) | 90–180 dias | Baixo (`hoteisrio.com.br` mudou de conteúdo; agenda real está em `abihrj.com.br`) | **200 OK** (**trouxe BaianaSystem na CasaBloco 2027 no Jockey Club!**) | **200 OK** | **Ativo (`portais-culturais-rj`)** |
| **Veja Rio** | `https://vejario.abril.com.br/wp-json/wp/v2/posts` | WP-JSON | 90–180 dias | Baixo | **200 OK** | **200 OK** | **Ativo (`portais-culturais-rj`)** |
| **Mapa dos Festivais** | `https://mapadosfestivais.com.br/wp-json/wp/v2/posts` | WP-JSON | 90–365 dias | Baixo | **200 OK** | **200 OK** | **Ativo (`portais-culturais-rj`)** |
| **Riotur (`riotur.rio`)** | `https://riotur.rio/` | Cloudflare WAF (`403`) | — | **Alto — Cloudflare WAF (`403`)** | **403 Bloqueado (WAF)** | **403 Bloqueado (WAF)** | Reportado como **bloqueado (WAF)**; coberto via Google News RSS (`site:riotur.rio`) |
| **Diário do Rio** | `https://diariodorio.com/wp-json/...` & `/feed/` | Bloqueado (`403`) | — | **Alto — WAF (`403`)** | **403 Bloqueado (WAF)** | **403 Bloqueado (WAF)** | Reportado como **bloqueado (WAF)**; coberto via Google News RSS (`site:diariodorio.com`) |
| **Live Hoje** | `https://livehoje.com.br/` | Cloudflare WAF (`403`) | — | **Alto — Cloudflare WAF (`403`)** | **403 Bloqueado (WAF)** | **403 Bloqueado (WAF)** | Reportado como **bloqueado (WAF)**; coberto via Google News RSS (`site:livehoje.com.br`) |
| **Rio Show / O Globo** | `https://oglobo.globo.com/` | Paywall / RSS `400` | — | Paywall / RSS descontinuado | **400 RSS** | **200 via Google News RSS** | Coberto via Google News RSS (`site:oglobo.globo.com`) |
| **Google News RSS (Queries Amplas RJ)** | `https://news.google.com/rss/search` | RSS XML | 90–240 dias (cobrindo palcos/bairros: Jockey Club, Marina da Glória, Circo Voador, Fundição Progresso, Cidade das Artes, Riocentro, Copacabana, Ipanema, Gávea, Lapa, Flamengo — sem exigir `"Rio de Janeiro"` no título) | Baixo | **200 OK** | **200 OK** | **Ativo (`google-news-rj`)** |
