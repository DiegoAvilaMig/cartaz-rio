# Cartaz Rio — Claro & Petrobras

Aplicativo web minimalista para compilar, buscar e organizar eventos culturais, shows, festivais, exposições e competições no **Rio de Janeiro** patrocinados pela **Claro** ou pela **Petrobras**.

## O que inclui

- **Agenda unificada** com busca sem acento (`/` ou `⌘K`), filtros combináveis por marca (`Claro` / `Petrobras`), tipo (`Fixos` / `Pontuais`), categoria, período, região e eventos salvos.
- **Diretório de Espaços Fixos** (8 espaços monitorados no RJ):
  - **Petrobras:** Theatro Municipal, Sala Cecília Meireles, Teatro Poeira / Poeirinha, Teatro Rival Petrobras, Petrobras Futuros (antigo Oi Futuro), MAM Rio – Espaço Petrobras e Orquestra Petrobras Sinfônica.
  - **Claro:** Teatro Claro MAIS RJ.
- **Eventos Pontuais e Anuais** (Rio Open, Claro Verão Rio, Rio2C, Web Summit Rio, Rio Gastronomia, Spanta Neném & Spantinha, Festival do Rio).
- **Calendário mensal** com marcadores por marca.
- **Cadastro manual rápido** para adicionar novos eventos pontuais descobertos no dia a dia.
- **Atualização automática diária às 07:00 (horário de Brasília)** com 3 camadas:
  1. **Railway Cron Service (`daily-sync-cron`)**: agenda `0 10 * * *` (10:00 UTC = **07:00 `America/Sao_Paulo`**) chamando `POST /api/cron/daily-sync` com `Authorization: Bearer <SYNC_CRON_SECRET>`.
  2. **Checagem automática de frescor** em `GET /api/events`: se já passou das 07:00 BRT e ainda não houve busca hoje, dispara coleta automaticamente e adiciona os novos eventos à lista.
  3. **CLI local** (`npm run sync`) para rodar manualmente ou agendar no seu Mac (`crontab` / `launchd`).

## Rodando localmente

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000`.

### Comandos úteis

```bash
npm run sync   # Executa coleta ao vivo nos sites oficiais e salva em data/synced-cache.json
npm run test   # Roda testes unitários (Vitest)
npm run build  # Build de produção Next.js
```

### Agendamento local opcional às 07:00 (macOS/Linux)

Se quiser rodar o sync local todo dia às 07:00 mesmo sem abrir o app:

```cron
0 7 * * * cd "/Users/diegoavila/Downloads/claro:petrobras" && npm run sync >> /tmp/cartaz-rio-sync.log 2>&1
```

## Deploy no Railway (com persistência + Cron 07h BRT)

1. **Serviço web (`cartaz-rio`)**: conectado ao repositório GitHub, com:
   - **Volume persistente** montado em `/data` (`RAILWAY_VOLUME_MOUNT_PATH=/data`), garantindo que `synced-cache.json` e `custom-events.json` sobrevivam a restarts e novos deploys.
   - **Healthcheck**: `/api/health` (confirma `{ ok: true, dataDir: "/data", persistentVolume: true }`).
   - **Variáveis**: `RAILPACK_NODE_VERSION=22`, `TZ=America/Sao_Paulo` e `SYNC_CRON_SECRET=${{shared.SYNC_CRON_SECRET}}`.
   - **Start command**: `./node_modules/.bin/next start -H 0.0.0.0 -p ${PORT:-3000}`.
2. **Serviço Cron (`daily-sync-cron`)**: imagem `node:20-alpine` agendada com `0 10 * * *` (UTC, equivalente a **07:00 BRT**), fazendo `POST` autenticado em `/api/cron/daily-sync` usando a variável compartilhada `SYNC_CRON_SECRET`.
