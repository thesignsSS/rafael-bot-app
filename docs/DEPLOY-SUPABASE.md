# Deploy automático do Supabase (self-hosted)

O Effectus usa o Supabase self-hosted em `https://supabase.thesignssolution.com`. Tudo que fica em `supabase/` neste repositório (Edge Functions e SQL) é publicado no servidor pelo workflow [`.github/workflows/supabase-deploy.yml`](../.github/workflows/supabase-deploy.yml) quando muda na `main`. Ninguém precisa copiar arquivo nem rodar SQL na mão.

## O que o workflow faz

1. Copia cada pasta de `supabase/functions/*` para a pasta de funções do servidor (sem apagar as funções que já existem lá, como `main`).
2. Aplica os arquivos de `supabase/migrations/*.sql` que ainda não rodaram, em ordem de nome, cada um numa transação. O controle fica na tabela `effectus.applied_migrations`.
3. Reinicia o container das Edge Functions.
4. Faz um teste rápido: `POST /functions/v1/certidoes` sem login deve responder 401.

Também dá para rodar na mão: GitHub → Actions → **Supabase deploy** → **Run workflow**.

## Configuração única (feita pela equipe que administra o servidor)

### 1. Chave SSH só para o deploy

No servidor do Supabase:

```bash
ssh-keygen -t ed25519 -N "" -C "github-actions-effectus" -f ~/.ssh/effectus_deploy
cat ~/.ssh/effectus_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/effectus_deploy
```

O último comando mostra a chave **privada**: ela vai no secret `SUPABASE_SSH_KEY` e depois pode ser apagada do servidor (`rm ~/.ssh/effectus_deploy`). O usuário SSH precisa conseguir rodar `docker` (root ou grupo `docker`).

### 2. Descobrir pasta e containers

```bash
docker ps --format '{{.Names}}' | grep -Ei 'db|edge|functions'
```

Anote o nome do container do Postgres (ex.: `supabase-db`) e o das Edge Functions (ex.: `supabase-edge-functions`).

```bash
docker inspect <container-das-edge-functions> --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
```

A linha que termina em `-> /home/deno/functions` mostra a pasta de funções no servidor (ex.: `/root/supabase/docker/volumes/functions`). No Dokploy ela costuma ficar em `/etc/dokploy/compose/<app>/files/volumes/functions`.

### 3. Cadastrar no GitHub

`thesignsSS/rafael-bot-app` → **Settings → Secrets and variables → Actions**

| Tipo | Nome | Valor |
|------|------|-------|
| Secret | `SUPABASE_SSH_HOST` | IP ou host do servidor do Supabase |
| Secret | `SUPABASE_SSH_USER` | usuário SSH (ex.: `root`) |
| Secret | `SUPABASE_SSH_KEY` | conteúdo da chave privada do passo 1 |
| Secret | `SUPABASE_FUNCTIONS_DIR` | pasta de funções do passo 2 |
| Variable | `SUPABASE_DB_CONTAINER` | só se for diferente de `supabase-db` |
| Variable | `SUPABASE_FUNCTIONS_CONTAINER` | só se for diferente de `supabase-edge-functions` |

### 4. Token da Infosimples (uma vez)

Adicionar `INFOSIMPLES_TOKEN` no ambiente do serviço de funções:

- **Dokploy:** projeto do Supabase → aba **Environment** → `INFOSIMPLES_TOKEN=...`, e no `docker-compose` em `functions → environment`: `INFOSIMPLES_TOKEN: ${INFOSIMPLES_TOKEN}` → **Redeploy**.
- **Docker Compose puro:** mesma linha no `.env` e no `docker-compose.yml`, depois `docker compose up -d functions`.

O token não fica no GitHub nem no frontend.

### 4.1 Tempo limite das funções (uma vez)

O Supabase self-hosted encerra cada Edge Function depois de 60 s (`workerTimeoutMs` em `volumes/functions/main/index.ts`). A função `certidoes` pode precisar de até ~130 s (duas tentativas na Receita). Trocar a linha:

```ts
const workerTimeoutMs = 1 * 60 * 1000
```

por:

```ts
const workerTimeoutMs = 150 * 1000
```

No Dokploy: projeto do Supabase → **Advanced → Volumes** → `/volumes/functions/main/index.ts` → editar → salvar → **Deploy** (e reiniciar o container `functions`, se precisar).

### 5. Primeira execução

GitHub → Actions → **Supabase deploy** → **Run workflow** (branch `main`). O log deve mostrar `+ aplicando: 20261202180000_certidoes.sql` e `status: 401` no teste. Se o SQL já tinha sido rodado à mão, não tem problema: ele é idempotente.

### 6. Frontend

No projeto do frontend no Dokploy, build arg `VITE_CERTIDOES_MOCK=false` e novo deploy.

## Regras para quem altera `supabase/`

- **Nunca editar uma migration já aplicada.** Para mudar o banco, criar um arquivo novo em `supabase/migrations/` com prefixo de data/hora maior (`AAAAMMDDHHMMSS_descricao.sql`).
- Preferir SQL idempotente (`if not exists`, `on conflict do nothing`, `drop policy if exists`).
- Segredos (tokens de fornecedores) vão no ambiente do serviço de funções, nunca no repositório.
