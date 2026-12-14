# Estado atual do Effectus

Documentação do projeto na versão **0.0.0**. Última revisão: bootstrap de perfil atual via `/api/me`, integração real de propostas com backend, auth Supabase e permissionamento.

## Resumo

| Aspecto | Situação atual |
|---------|----------------|
| **Propósito** | Frontend SPA do Effectus; auth com Supabase e cadastro de proposta imobiliária |
| **Stack** | React 19, TypeScript 5.8, Vite 6, Tailwind CSS 4, ESLint 9 |
| **Linguagem** | TypeScript (`.ts` / `.tsx`), modo `strict` |
| **Roteamento** | `react-router-dom`: `/` e `/propostas` protegidas (layout dashboard); `/redefinir-senha` pública (valida token manualmente); `/login`, `/cadastro`, `/recuperar-senha` para convidados |
| **Auth** | Supabase (`signInWithPassword`, `signUp`, `resetPasswordForEmail`, `updateUser`, sessão em localStorage, `AuthProvider`) |
| **Validação** | Zod (`loginSchema`, `signupSchema`, `forgotPasswordSchema`, `resetPasswordSchema`) nos formulários de auth |
| **Design** | Tokens em `src/index.css` (@theme) conforme [DESIGN.md](../DESIGN.md) |
| **Estado global** | `AuthProvider` + `useAuth` (sessão Supabase, `currentUserProfile`, `role`, `isAdmin`, `isCorretor`) |
| **Preferências** | `PreferencesProvider` + `usePreferences` (tema, fonte, densidade, layout de propostas, chat e notificações) |
| **Permissionamento** | perfil atual carregado de `GET /api/me`; guards em `ProtectedRoute` com `allowedRoles` opcional |
| **API / backend** | Supabase Auth (e-mail/senha); API pública do IBGE para municípios do Ceará; endpoints HTTP do bot para perfil atual, criação, listagem, detalhe e situação de propostas e para o cadastro automático no CAIXA Aqui (robô); recuperação ainda stub |
| **Testes** | Não configurados |
| **CI/CD** | Não configurado |
| **Variáveis de ambiente** | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_FORM_SUBMISSION_API_URL`, `VITE_FORM_SUBMISSION_API_KEY` (ver `.env.example`) |

## Stack e versões instaladas

| Pacote | Papel |
|--------|--------|
| `react` / `react-dom` | UI |
| `react-router-dom` | Rotas SPA + guards |
| `@supabase/supabase-js` | Cliente Supabase Auth |
| `sonner` | Toasts (erros de auth) |
| `zod` | Schemas e validação de formulários |
| `typescript` | Verificação de tipos (`tsc -b`) |
| `vite` | Dev server e build |
| `@vitejs/plugin-react` | Fast Refresh e TSX |
| `tailwindcss` + `@tailwindcss/vite` | Estilos (tokens via `@theme`) |
| `typescript-eslint` | Lint TypeScript |

**Pré-requisito:** Node.js 20.19+ ou 22.12+.

## Estrutura de diretórios

```
effectus-app/
├── .env.example
├── DESIGN.md
├── docs/
│   └── ESTADO-ATUAL.md
├── supabase/
│   ├── functions/certidoes/  # Edge Function: certidões via Infosimples
│   └── migrations/           # SQL a rodar no SQL Editor (tabela + bucket)
├── src/
│   ├── components/
│   │   ├── auth/            # ProtectedRoute, GuestRoute
│   │   ├── dashboard/       # DashboardSidebar, DashboardHeader, SidebarNavItem
│   │   └── ui/              # AuthHeader, Button, Checkbox, TextField, Card, ...
│   ├── contexts/
│   │   ├── AuthProvider.tsx
│   │   └── auth-context.ts
│   ├── hooks/
│   │   ├── useAuthSession.ts
│   │   ├── usePermissionDeniedToast.ts
│   │   └── usePasswordRecoveryAccess.ts
│   ├── lib/
│   │   ├── auth/
│   │   │   └── roles.ts
│   │   └── supabase.ts
│   ├── layouts/
│   │   ├── AuthShell.tsx
│   │   └── DashboardLayout.tsx
│   ├── pages/
│   │   ├── home/            # Rota protegida: Nova Proposta
│   │   ├── certidoes/       # Consulta de certidões (Edge Function `certidoes` ou simulação)
│   │   ├── propostas/       # Listagem e detalhe de propostas via backend
│   │   ├── login/
│   │   ├── cadastro/        # signUp integrado
│   │   ├── recuperar-senha/ # resetPasswordForEmail
│   │   └── redefinir-senha/ # updateUser após link do e-mail
│   ├── routes/
│   │   └── AppRoutes.tsx
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── index.html
└── ...
```

## Fluxo da aplicação

```mermaid
flowchart LR
  indexHtml[index.html] --> mainTsx[main.tsx]
  mainTsx --> router[BrowserRouter]
  router --> app[App AuthProvider]
  app --> loading{isLoading?}
  loading -->|sim| spinner[SessionLoadingScreen]
  loading -->|não| routes[AppRoutes]
  routes --> home["/ home protegida"]
  routes --> propostas["/propostas listagem"]
  routes --> redefinir["/redefinir-senha token manual"]
  routes --> login["/login convidado"]
  routes --> cadastro["/cadastro convidado"]
  routes --> recuperar["/recuperar-senha convidado"]
```

1. `index.html` carrega `/src/main.tsx`.
2. `AuthProvider` resolve sessão via `getSession` + `onAuthStateChange`.
3. Com sessão válida, chama `GET /api/me?userId=<user.id>` com `x-api-key` para reconstruir `currentUserProfile`.
4. Enquanto sessão/perfil carregam, exibe spinner fullscreen.
5. Rotas protegidas (`/`) redirecionam para `/login` sem sessão.
6. Rotas de convidado (`/login`, etc.) redirecionam para `/` se já logado.
7. `/redefinir-senha` valida token manualmente; sem token válido não cria sessão.
8. Login chama `signInWithPassword`; erro → toast genérico em PT; sucesso → `/`.
9. Cadastro chama `signUp` com `user_metadata.full_name`; sessão → `/`; sem sessão → tela de confirmação de e-mail.
10. Recuperação: `resetPasswordForEmail` → e-mail com link Supabase → `/redefinir-senha` (validação manual do token) → `updateUser` → `signOut` → `/login` com toast de sucesso.

## Comportamento da UI atual

### `/` (protegida)

- Tela "Nova Proposta" exibida após login.
- Layout compartilhado (`DashboardLayout`): sidebar com navegação, header com título e logout.
- Formulário de dados do cliente: nome, CPF obrigatório, telefone obrigatório e e-mail obrigatório com validação de formato.
- Formulário de dados do imóvel: tipo (`Novo`/`Usado`) e município obrigatório com busca carregada pela API pública do IBGE.
- Área de documentos adicionais com upload múltiplo, lista de arquivos selecionados e remoção individual antes do envio.
- Campo aberto de informações adicionais com limite de 10.000 caracteres.
- Resumo da proposta atualizado em tela e validação básica antes de enviar.
- Envio converte os anexos para base64 sem prefixo Data URL e faz `POST` para o endpoint do bot configurado em `VITE_FORM_SUBMISSION_API_URL`.
- O submit consulta o usuário autenticado no Supabase no momento do envio e inclui `brokerUserId` (`user.id`) no payload.
- `formData` inclui os campos principais para persistência do cliente: `CPF do Cliente`, `E-mail do Cliente` e `Telefone do Cliente`.
- Arquivos aceitos no envio: `pdf`, `doc`, `docx`, `xls`, `xlsx`, `jpeg`, `jpg`, `png`, `txt`.
- Feedback de envio: botão em loading, toast de sucesso completo quando a API retorna `ok: true` e `savedClient !== false`; aviso quando arquivos foram enviados mas `savedClient === false`; erro amigável para falhas de validação, autorização, endpoint ou servidor.
- Após criação bem-sucedida, redireciona para `/propostas/:proposalId`.

### `/propostas` (protegida)

- Tela "Minhas Propostas" com quadro kanban de propostas agrupadas por situação. As colunas vêm de `GET /api/proposals/statuses`, mas o quadro aplica a ordem canônica: `Em análise`, `Pendente`, `Condicionado`, `Reprovado`, `Aprovado`, `Validação de Renda`, `Renda Validada`, `Renda Não Validada`, `Engenharia`, `Formulários`, `Aguardando Reserva`, `Conformidade`, `Agendamento na Agência`, `ITBI`, `Assinatura de Contrato`, `Registro` e `Finalizado`.
- Dados consumidos de `GET /api/proposals?brokerUserId=<uuid>&page=<n>&pageSize=100&search=<texto>`; o frontend busca os lotes necessários para montar todas as colunas do quadro.
- Busca por cliente, corretor ou código da proposta via parâmetro `search`, sem diferenciar maiúsculas/minúsculas ou acentos (`José` também é encontrado por `jose`).
- Filtro local por situação disponível para todos os usuários e combinável com a busca; administradores também podem combiná-lo com o filtro por corretor. No Kanban, uma situação selecionada exibe somente sua coluna; `Todas as situações` restaura o quadro completo.
- O botão `Filtros avançados` abre um modal em que o corretor é selecionado individualmente e habilita outro select com apenas os clientes vinculados a ele. Situação, tipo de imóvel e presença de documentos aceitam múltipla escolha, além do período de criação. `Com documentos` e `Sem documentos` usam a contagem completa da aba `Proposta`, incluindo documentos legados sem escopo registrado. Valores da mesma categoria usam lógica `OU`; categorias distintas são combinadas com `E`. A data `Até` só é habilitada após preencher `De`; sem `Até`, o filtro considera todas as propostas criadas desde `De`.
- Exibe loading, erro, estado vazio e total de itens retornado pelo backend.
- Layout compartilhado via `DashboardLayout` (sidebar com navegação, header com título por rota, footer).
- Botão "Nova Proposta" redireciona para `/`.
- Cards do kanban navegam para `/propostas/:proposalId`.
- Apenas administradores podem arrastar cards entre colunas. Corretores visualizam o mesmo quadro, mas sem drag and drop.
- Mudança de coluna atualiza a situação da proposta via `PATCH /api/proposals/:proposalId` com payload mínimo de status.

### Comunicados após login

- Após a sessão e o perfil autenticado estarem disponíveis, o sistema pode abrir comunicados operacionais em um modal global.
- O comunicado `renda-formal-2026-07` apresenta a nova regra de comprovação de renda com identidade visual da Effectus.
- O ícone `X`, o clique no fundo, a tecla `Esc` e o botão `Fechar` encerram apenas a exibição atual. O botão `Não exibir mais` grava a chave versionada `effectus-announcement:hidden:renda-formal-2026-07:<userId>` no `localStorage`, mantendo a preferência separada por usuário e permitindo que comunicados futuros usem novas versões.

### `/perfil` (protegida)

- Tela de conta e preferências do usuário.
- Preferências disponíveis: tema, tamanho da fonte, densidade, layout padrão de propostas, papel de parede do chat, comportamento do Enter e notificações.
- Temas disponíveis: `Claro`, `Escuro`, `Graphite`, `Rose`, `Emerald`, `Sunset`, `Brazuca` e `Brazuca Escuro`.
- Os temas `Brazuca` e `Brazuca Escuro` trazem paleta inspirada no Brasil e no universo do futebol.
- Administradores com permissão podem visualizar a aba `Preferências dos usuários`, com insights agregados de adoção e uso por tema/configuração.

### `/propostas/:proposalId` (protegida)

- Consome `GET /api/proposals/:proposalId?brokerUserId=<uuid>`.
- Cabeçalho com código da proposta e corretor.
- Exibe badge de situação da proposta.
- Administradores podem alterar a situação da proposta na tela de detalhe; corretores apenas visualizam a situação.
- Quando a proposta está em `Aprovado` ou `Validação de Renda`, o detalhe prioriza duas abas: `Dados da Proposta` e `Validação de Renda`.
- A aba `Validação de Renda` traz formulário com produto, cidade do imóvel herdada da proposta, valores financeiros, tipo do imóvel, descrição detalhada da atividade, tipo de renda e campos de documentos por categoria.
- Os campos de documentos da validação de renda mudam conforme o tipo de renda selecionado (`Renda formal`, `Renda informal` ou `Renda mista`).
- Após `Aprovado`, corretores ficam em modo somente leitura para os dados cadastrais, compartilhamento e gestão de convidados. Proprietário, convidados vinculados e administradores continuam podendo enviar documentos e comentários em qualquer situação.
- Cards de dados do cliente, dados do imóvel e informações adicionais.
- Lista de documentos enviados com nome, tamanho e data de upload.
- As áreas `Proposta`, `Validação de Renda`, `Vendedor` e `Imóvel` reutilizam o mesmo componente de comentários, permitindo ao proprietário, convidados e administradores registrar mensagens identificadas por foto, nome, data e horário. Quando o histórico possui rolagem interna, a lista abre automaticamente no comentário mais recente.
- Comentários e auditorias de documentos são separados no JSON por `scope` (`proposal`, `income_validation`, `seller` ou `property`). Cada área exibe apenas seu próprio histórico; registros antigos sem escopo são tratados como `proposal`.
- A `Linha do tempo` agrega todos os escopos; uploads aparecem identificados como `Documento anexado` ou `Documentos anexados`.
- Edição da proposta via PATCH; documentos com visualizar, baixar individualmente, renomear, excluir, upload adicional e baixar tudo em zip. Proprietário, convidados vinculados e administradores podem visualizar e baixar documentos de todas as áreas em qualquer situação; o ZIP agrega documentos da Proposta, Vendedor, Imóvel e Validação de Renda. Administradores podem excluir qualquer documento; proprietário e convidados só podem excluir arquivos enviados pelo próprio usuário.
- Mutações de proposta/documentos fazem refetch do detalhe após sucesso.
- Exibe loading, erro e redireciona para `/propostas` quando a proposta não é encontrada.

- A área de modelos de e-mail para administradores inclui `Autorizar QV`, `Desbloquear Cadastro`, `Vincular imóvel`, `Extrato FGTS`, `Cancelar proposta no siopi` e `Avaliação com erro` (definidos em `src/pages/propostas/lib/proposalEmailTemplates.ts`). `Avaliação com erro` usa nome e `CPF:` do cliente e pede a tela do erro em anexo: anexar o print na própria aba **Email** antes de enviar. `Vincular imóvel` usa o assunto `vincular imóvel`, preenche o Código do Imóvel quando registrado no `formData` e inclui o CCA `000635448`; o corpo permanece editável antes do envio.

- O `Histórico de envios` de e-mails consulta `GET /api/proposals/:id/emails?brokerUserId=` e mostra, em cada envio, ícone de status (respondido / aguardando / expirado após 5 dias). Se o endpoint falhar, o status é calculado pela idade do envio. Clicar no ícone de respondido abre modal com a resposta formatada.
- Respostas de e-mail (autor `Resposta por e-mail`) não aparecem mais na aba de comentários; só na linha do tempo, como `Resposta de e-mail recebida`.
- **Aviso no sino para administradores:** quando chega a resposta de um e-mail enviado pela proposta, todos os administradores devem receber uma notificação do tipo `proposal_email_reply_received`. Clicar nela abre `/propostas/:id?tab=email` (aba **Email** do detalhe, só para admin). Em **Perfil → Preferências**, admins têm o filtro `Respostas de e-mail` (chave `email_replies`, ligado por padrão).

#### Contrato: notificação de resposta de e-mail (backend)

O frontend só lê `GET /api/notifications?userId=` (via `src/lib/notifications.ts`); quem cria a notificação é o servidor do bot, que não está neste repositório. Ao registrar a resposta (o mesmo ponto que hoje grava o comentário `Resposta por e-mail` e marca o envio como `replied`), o backend deve inserir uma notificação para **cada usuário com role `admin`**:

```json
{
  "userId": "<uuid do admin>",
  "proposalId": "<uuid da proposta>",
  "conversationId": null,
  "type": "proposal_email_reply_received",
  "title": "Resposta de e-mail recebida",
  "message": "<remetente> respondeu \"<assunto>\" na proposta de <cliente>.",
  "readAt": null
}
```

Uma notificação por resposta recebida (não por e-mail enviado). O sino consulta a cada 30 s, então o aviso aparece em até 30 s sem recarregar a página.

O `check` de `public.notifications.type` precisa aceitar `proposal_email_reply_received`. A migration `supabase/migrations/20261207120000_add_email_reply_notification_type.sql` fica **neste repositório** (não no `effectus-backend`) porque o workflow `Supabase deploy` daqui aplica migrations automaticamente; o deploy do backend não aplica SQL. Ela recria o `check` com todos os tipos em uso. Ao criar um tipo de notificação novo no backend, repetir o padrão: nova migration aqui com a lista completa de tipos.

### Cadastro automático no CAIXA Aqui (robô)

Ao enviar uma proposta, o servidor do bot lê os documentos anexados e um **robô** cadastra o cliente no CAIXA Aqui (Serviços ao Cliente → Negócios → Cadastro de Clientes), usando a sessão que o operador abriu à mão num computador do escritório. Código do robô, fila e regras: `effectus-backend` (`robo-caixaaqui/` e seção "Robô CAIXA Aqui" do README).

- **Aba `Cadastro CAIXA`** no detalhe da proposta (só admin; `?tab=caixa` abre direto): situação do pedido, mensagem do robô, botão **Ver print do robô** (última tela), campos que faltam e todos os dados que o robô vai usar, editáveis enquanto o pedido está em `Faltam dados`, `Na fila`, `Falhou`, `Conferir tela` ou `Bloqueado`.
  - **Salvar e enviar ao robô**: se nada faltar, o pedido volta para a fila.
  - **Ler documentos de novo**: relê os documentos da proposta (aba Proposta + Validação de Renda). Em proposta enviada antes do robô existir, cria o pedido.
  - **Marcar como conferido**: depois de `Cadastrado (conferir)` ou `Já tinha cadastro`.
  - Em `Bloqueado`, atalho para a aba Email (modelo "Desbloquear Cadastro").
- **Situações:** `Lendo documentos`, `Faltam dados`, `Na fila do robô`, `Robô cadastrando`, `Cadastrado (conferir)`, `Já tinha cadastro` (CPF já existia: o robô **não altera nada**), `Cadastro bloqueado`, `Falhou`, `Conferir tela` (robô parou: campo não encontrado, opção ambígua, tela desconhecida ou modo teste).
- **Quadro `/propostas` (admin):** selo `CAIXA: <situação>` no card e, ao lado de "Nova Proposta", a situação do robô (`online`, `cadastrando`, `sessão caiu`, `desligado` sem sinal há 3 min, `nunca conectado`). Atualiza a cada 60 s.
- **Sino (admin):** `caixa_registration_completed` (concluiu, conferir), `caixa_registration_attention` (faltam dados, bloqueado, falhou, conferir, já tinha cadastro) e `caixa_robot_session_lost` (entrar de novo no CAIXA Aqui na janela do robô). Clique abre a aba `Cadastro CAIXA`. Filtro em Perfil → Preferências: `Robô do cadastro CAIXA` (chave `caixa_registration`).
- **Por que assim:** o CAIXA Aqui não tem API; o robô usa a sessão do operador para nunca digitar senha (sem risco de bloquear o usuário por erro de login) e roda num PC do escritório porque o portal pode derrubar sessão usada de outro IP. Cadastro errado na Caixa é difícil de desfazer, por isso o robô não conclui quando qualquer campo falha, não mexe em CPF já cadastrado e começa em modo teste (`DRY_RUN=true`, preenche sem concluir).
- **Pendente:** o robô foi escrito a partir dos prints das telas e testado numa cópia simulada; falta confirmar com o HTML real a seta entre as partes do formulário, a mensagem de bloqueio, a mensagem após "Concluir Cadastro" e o que "Salvar" da renda pede.
- **SQL:** `supabase/migrations/20261208120000_caixa_registration_robot.sql` (tabelas `caixa_registration_jobs` e `caixa_robot_status`, novos tipos no `check` de `notifications`).

### Solicitações de Engenharia

- A própria tela de dados do detalhe da solicitação concentra a lista `Documentos Anexados`, onde é possível anexar arquivos, comentar, visualizar, baixar, excluir e renomear documentos, respeitando a permissão de edição da solicitação.
- Cada anexo informa o responsável pelo envio e a data e hora em que foi adicionado.

### Certidões (`/certidoes`, protegida)

- Item **Certidões** no menu lateral, disponível para qualquer usuário logado.
- Formulário de consulta: CPF ou CNPJ (máscara automática e validação dos dígitos verificadores), nome do titular opcional e seleção das certidões. O FGTS (CRF) só aparece para CNPJ. **Data de nascimento** aparece (e é obrigatória) quando o documento é CPF e a Federal está marcada: a Receita exige o parâmetro `birthdate` (aaaa-mm-dd) na consulta por CPF. A data não é salva no banco.
- Certidões integradas: **Federal** (Receita/PGFN), **Trabalhista** (CNDT/TST), **FGTS** (CRF) e **Estadual do Ceará** (CND da SEFAZ-CE, CPF ou CNPJ). O tipo `estadual` aponta só para o Ceará: cada SEFAZ é um serviço diferente na Infosimples, e para outros estados seria preciso escolher a UF no formulário (ou usar a API unificada de CND estadual, que exige certificado digital). Municipal existe no catálogo (`supported: false`) e só aparece no modo simulação. Catálogo em `src/pages/certidoes/lib/certidoesCatalog.ts`.
- **Reaproveitamento:** a função devolve certidões ainda válidas do histórico (mesmo documento e tipo, `expires_at` no futuro, status ≠ `erro`) em vez de pagar nova consulta. A opção "Emitir de novo mesmo se houver certidão válida" envia `forceRefresh: true`. Federal e FGTS também pedem `preferencia_emissao=2via` à Infosimples.
- Histórico com filtro por CPF/CNPJ (no servidor) e por situação (seletor com contagem por situação; filtra no navegador as certidões já carregadas, ou seja, as 50 mais recentes da busca), situação colorida, código de controle, data de emissão, validade ("vence em X dias" a partir de 15 dias do vencimento; "Vencida" depois) e download do PDF. O botão "Emitir novamente" aparece para certidões com erro ou perto de vencer.
- CPF aparece parcialmente mascarado na lista (`***.982.247-**`), por LGPD.
- **Modo simulação:** com `VITE_CERTIDOES_MOCK` diferente de `false` (padrão), a tela usa dados fictícios de `certidoesMock.ts`, com aviso na tela. A situação depende do último dígito do documento: `9` positiva (FGTS: irregular), `8` positiva com efeito de negativa, `7` erro, demais negativa (FGTS: regular).
- **Arquitetura:** tela → Edge Function `certidoes` do Supabase → Infosimples. O token fica só nos Secrets da função (`INFOSIMPLES_TOKEN`); resultados na tabela `public.certidoes` e arquivos no bucket privado `certidoes`.
- **Por quê no Supabase e não no servidor do bot:** o acesso ao servidor do bot (repositório e Dokploy) não estava disponível na implantação, e o Supabase do Effectus (self-hosted da The Signs Solution) já é usado para auth. A tela só conhece a interface `list` / `request` / `download`; mover para o bot no futuro exige trocar só `certidoesApi.ts`.
- **Pendente:** aba de certidões no detalhe da proposta (usando `proposalId`), disparo automático por etapa, Estadual de outros estados, Municipal.

#### Como ativar a consulta real

O Effectus usa o Supabase self-hosted (`https://supabase.thesignssolution.com`). Função e SQL são publicados automaticamente pelo workflow `Supabase deploy` quando `supabase/` muda na `main`; a configuração única (SSH, secrets do GitHub, `INFOSIMPLES_TOKEN`) está em [DEPLOY-SUPABASE.md](DEPLOY-SUPABASE.md). Depois dela:

1. Ativar no painel da Infosimples os serviços `receita-federal/pgfn`, `tribunal/tst/cndt`, `caixa/regularidade` e `sefaz/ce/certidao-debitos`.
2. Rodar o workflow (GitHub → Actions → **Supabase deploy** → Run workflow) ou fazer merge de algo em `supabase/`.
3. Frontend: build arg `VITE_CERTIDOES_MOCK=false` no Dokploy e novo deploy.
4. Teste: consultar a Federal de um CPF conhecido; conferir linha em `public.certidoes` (inclui `provider_code`, `provider_price` e `provider_response`) e o arquivo no bucket `certidoes`.

### `/login`

- Card central (Proton Enterprise): logo, e-mail, senha, toggle visibilidade.
- Erros de campo em português via Zod (senha mín. 6 caracteres).
- Erro de credenciais: toast "E-mail ou senha incorretos" (sonner).
- E-mail não confirmado: toast "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada."
- Links para `/recuperar-senha` e `/cadastro`.
- Após redefinir senha: toast "Senha redefinida com sucesso. Faça login com sua nova senha." (via `location.state`).

### `/cadastro`

- Formulário: nome completo, e-mail, senha, confirmar senha, checkbox de termos.
- Validação Zod em português; nome salvo em `user_metadata.full_name`.
- Erro de API: toast genérico "Não foi possível criar a conta. Tente novamente."
- Pós-cadastro: se Supabase retornar sessão → `/`; senão → tela inline "Confirme seu e-mail".
- Link para `/login` ("Já tem uma conta? Entrar").

### `/recuperar-senha`

- Formulário com e-mail; chama `resetPasswordForEmail` com `redirectTo: {origin}/redefinir-senha`.
- Sucesso → tela inline "Verifique seu e-mail" (padrão do cadastro).
- Erro de API → toast genérico "Não foi possível enviar. Tente novamente."
- Redireciona para `/` se o usuário já estiver autenticado (`GuestRoute`).

### `/redefinir-senha` (pública, validação manual)

- Rota fora de `ProtectedRoute`/`GuestRoute`; sessão **não** é criada automaticamente pela URL (`detectSessionInUrl: false`).
- Hook valida token da URL (`setSession` no hash ou `verifyOtp` na query); link inválido/expirado → `signOut` + redirect `/recuperar-senha`.
- Link válido → sessão temporária de recovery (necessária para `updateUser`) + formulário nova senha + confirmar (Zod).
- Sucesso → `signOut` → `/login` com toast. Refresh durante o fluxo via flag em `sessionStorage`.

## Configuração Supabase (recuperação de senha)

No Dashboard → **Authentication**:

| Campo | Valor dev |
|-------|-----------|
| **Site URL** | `http://localhost:5173` |
| **Redirect URLs** | `http://localhost:5173/redefinir-senha` |

**Email Templates → Reset password:** o link deve usar `href="{{ .ConfirmationURL }}"` (fluxo implicit para SPA). Alternativa: `href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery"` (exige `verifyOtp` no hook — já implementado).

Referências: [Password-based Auth](https://supabase.com/docs/guides/auth/passwords#resetting-a-password), [Email Templates](https://supabase.com/docs/guides/auth/auth-email-templates).

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

```
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-anon-key
VITE_FORM_SUBMISSION_API_URL=http://localhost:3335/api/form-submissions
VITE_FORM_SUBMISSION_API_KEY=sua-api-key-do-bot
VITE_CERTIDOES_MOCK=true
```

`VITE_CERTIDOES_MOCK`: `false` faz a tela `/certidoes` chamar a Edge Function `certidoes` do Supabase; qualquer outro valor (ou ausente) usa dados simulados. O token da Infosimples **não** é variável do frontend: fica em Supabase → Edge Functions → Secrets (`INFOSIMPLES_TOKEN`).

No Supabase Dashboard: **Authentication → Providers → Email** habilitado.

## Contrato do perfil atual

O frontend chama `GET /api/me?userId=<uuid>` logo após restaurar a sessão Supabase, no refresh da página e sempre que precisa reconstruir o estado global de autorização.

Headers:

```http
x-api-key: <VITE_FORM_SUBMISSION_API_KEY>
```

Shape usado no estado global:

```ts
type CurrentUserProfile = {
  id: string
  fullName: string
  role: 'admin' | 'broker'
  isAdmin: boolean
}
```

Se o backend responder "Perfil não encontrado", o frontend aplica fallback local com os dados do usuário autenticado para não quebrar a UI.

## Contrato de envio ao bot

O frontend envia `POST` para `VITE_FORM_SUBMISSION_API_URL` com `Authorization: Bearer VITE_FORM_SUBMISSION_API_KEY`.

Payload esperado:

```json
{
  "brokerUserId": "uuid-do-auth-user",
  "brokerName": "Nome do corretor",
  "clientName": "Nome do cliente",
  "formData": {
    "Nome do Cliente Completo": "Nome do cliente",
    "CPF do Cliente": "07050796352",
    "E-mail do Cliente": "cliente@email.com",
    "Telefone do Cliente": "85999999999",
    "Tipo do Imóvel": "Novo",
    "Município do Imóvel": "Fortaleza",
    "UF do Imóvel": "CE",
    "Informações Adicionais": "texto livre"
  },
  "documents": [
    {
      "filename": "rg.pdf",
      "contentBase64": "..."
    }
  ]
}
```

Resposta esperada: `ok: true`, `proposalId`, `proposalCode` e `savedClient` indicando se o cliente foi persistido em `public.broker_clients`. Quando `savedClient === false`, o frontend exibe aviso de envio parcial; quando há `proposalId`, navega para o detalhe da proposta.

## Contrato de certidões

Edge Function do Supabase `certidoes` (`supabase/functions/certidoes/index.ts`), chamada com `supabase.functions.invoke('certidoes', { body })`, que envia o JWT da sessão. A função identifica o usuário pelo JWT; não há `brokerUserId` no body. Cliente em `src/pages/certidoes/lib/certidoesApi.ts`; tipos em `src/pages/certidoes/types/certidao.ts`.

**`{ "action": "request", ... }`** — solicita certidões.

```json
{
  "action": "request",
  "document": "52998224725",
  "documentType": "cpf",
  "holderName": "Maria Exemplo da Silva",
  "birthDate": "1985-04-10",
  "types": ["federal", "trabalhista"],
  "proposalId": "opcional",
  "forceRefresh": false
}
```

`types` aceitos pela função: `federal` | `trabalhista` | `fgts` | `estadual` (só Ceará); os demais são ignorados. `birthDate` (aaaa-mm-dd) é obrigatório quando `documentType` é `cpf` e a Federal precisa ser emitida (não reaproveitada); sem ele a função responde 400. Resposta: `{ "items": Certidao[], "reusedIds": string[] }`, em que `reusedIds` lista as certidões devolvidas do histórico sem nova consulta. As consultas novas rodam em paralelo; a chamada pode levar até ~2 min (até 60 s por tentativa na Infosimples; a Federal pode fazer uma segunda tentativa).

**`{ "action": "list", "document"?, "proposalId"?, "page"?, "pageSize"? }`** — histórico. Resposta: `{ items, total, page, pageSize }`. `document` filtra por dígitos (contém). Corretor vê as que pediu; admin (`app_metadata.role = "admin"`) vê todas.

**`{ "action": "download", "id" }`** — `{ "filename", "contentType", "base64" }` com o conteúdo do arquivo. O arquivo é o comprovante devolvido pela Infosimples (`site_receipts[]`): a função baixa os comprovantes e guarda o primeiro em PDF (pelo `content-type` ou pela assinatura `%PDF-`); se o órgão só tiver HTML, guarda o HTML. No frontend, um comprovante HTML não é baixado como `.html`: é convertido em PDF A4 no navegador (`src/pages/certidoes/lib/htmlToPdf.ts`, com `html-to-image` + `jspdf` carregados sob demanda; o HTML é renderizado num iframe sandbox sem scripts). A imagem usa `html-to-image` (SVG foreignObject, mesmo motor de layout do navegador) e não `html2canvas`: o html2canvas juntava palavras em texto justificado (ex.: certidão da SEFAZ-CE) e a camada de texto ficava deslocada da imagem. As posições das palavras são medidas no **próprio SVG** que vira imagem (o SVG do `toSvg` é embutido via DOM numa página HTML vazia, sem margem, e medido ali), e não no HTML original: a cópia feita pelo html-to-image nem sempre tem o mesmo layout do original, e a diferença se acumulava página abaixo, deslocando a seleção na parte de baixo da certidão da SEFAZ-CE. Não abrir esse SVG como documento próprio (iframe com `src` do SVG): isso derrubou o Chromium nos testes. O PDF gerado é uma imagem da página com uma camada de texto invisível por cima (palavra por palavra, na mesma posição, como PDF com OCR), então o texto é selecionável, copiável e pesquisável. A camada usa a fonte padrão Helvetica (WinAnsi): acentos do português funcionam; caracteres fora do Latin-1 podem sair trocados ao copiar. Se a conversão falhar, cai na janela de impressão (`printHtmlAsPdf.ts`) para o usuário escolher "Salvar como PDF". Certidões emitidas antes dessa mudança continuam com o arquivo antigo; para ter PDF, refazer a consulta com "forçar nova consulta". **Por que base64 e não URL assinada:** no Supabase self-hosted a URL assinada sai com o endereço interno do servidor (ex.: `http://kong:8000`), que o navegador não alcança. Compatibilidade: se a função publicada ainda for a versão antiga (devolve `{ url, filename }`), o frontend troca a origem da URL pela de `VITE_SUPABASE_URL` antes de baixar.

Objeto `Certidao`:

| Campo | Tipo | Observação |
|-------|------|------------|
| `id` | string | |
| `type` | string | um dos `types` |
| `document` / `documentType` | string / `cpf` \| `cnpj` | só dígitos |
| `holderName` | string \| null | informado ou o nome devolvido pelo órgão |
| `status` | `negativa` \| `positiva_efeito_negativa` \| `positiva` \| `regular` \| `irregular` \| `processando` \| `erro` | `regular`/`irregular` só no FGTS |
| `statusDetail` | string \| null | mensagem do órgão/fornecedor |
| `controlCode` | string \| null | `certidao_codigo` (Federal/TST) ou `crf` (FGTS) |
| `issuedAt` / `expiresAt` | ISO 8601 \| null | da resposta; se faltar, emissão + validade padrão (180/180/30 dias) |
| `hasPdf` | boolean | |
| `proposalId` | string \| null | |
| `requestedByName` | string \| null | |
| `createdAt` | ISO 8601 | |

Erros: `{ "error": "mensagem" }` com status 400, 401, 404 ou 500 (inclui token ausente/inválido). Falhas da Infosimples (site do órgão fora, documento sem dados etc.) **não** viram erro HTTP: a certidão é salva com `status: "erro"` e a mensagem em `statusDetail`, para aparecer no histórico com "Emitir novamente".

Mapeamento da Infosimples (`https://api.infosimples.com/api/v2/consultas/<serviço>`, POST form com `token`, `timeout` e `cpf`/`cnpj`; resposta com `code`, `code_message`, `header.price`, `data[]`, `errors[]`, `site_receipts[]`):

| Tipo | Serviço | Situação a partir de |
|------|---------|----------------------|
| `federal` | `receita-federal/pgfn` (+ `birthdate` para CPF) | `tipo` (Negativa / Positiva / Positiva com Efeitos de Negativa); fallback `conseguiu_emitir_certidao_negativa` |

**Novas tentativas e tempo limite.** Cada chamada à Infosimples tem até 60 s (`PROVIDER_TIMEOUT_SECONDS`). Na Federal, se a primeira chamada (com `preferencia_emissao=2via`) falhar por problema no site de origem (códigos 605/609/615 ou mensagens como "tentativas ... excedidas"), a função tenta uma vez emitindo direto, sem `preferencia_emissao`. Motivo: houve casos de "Tentativas de consultar o site ou aplicativo de origem excedidas" com o site da Receita funcionando para emissão manual. Erros desse tipo aparecem para o usuário como "O site do órgão não respondeu para o robô de consulta (...). Tente novamente em alguns minutos." As duas tentativas cabem no `read_timeout` de 150 s do Kong, desde que o `workerTimeoutMs` de `volumes/functions/main/index.ts` no servidor seja de pelo menos 150 s (o padrão do Supabase é 60 s; ver [DEPLOY-SUPABASE.md](DEPLOY-SUPABASE.md)).
| `trabalhista` | `tribunal/tst/cndt` | `conseguiu_emitir_certidao_negativa`; "efeito" no texto → positiva com efeito de negativa |
| `fgts` | `caixa/regularidade` | `situacao` (Regular / Irregular) |
| `estadual` | `sefaz/ce/certidao-debitos` (só Ceará) | `conseguiu_emitir_certidao_negativa` + `mensagem`; validade em `validade_data` |

`code` 200 = sucesso; 601 = token inválido (vira erro 500 "confira INFOSIMPLES_TOKEN"); demais códigos viram certidão com `status: "erro"`. A interpretação dos campos foi feita a partir da lista pública de campos de cada serviço; **validar com a primeira consulta real** e ajustar `classify()` na função se necessário.

## Contrato de propostas

### Status disponíveis

O frontend chama `GET /api/proposals/statuses` com `Authorization: Bearer VITE_FORM_SUBMISSION_API_KEY` para montar as colunas do kanban e as opções do seletor no detalhe.

Resposta esperada:

```json
{
  "items": [
    { "value": "em_analise", "label": "Em análise" },
    { "value": "pendente", "label": "Pendente" },
    { "value": "condicionado", "label": "Condicionado" },
    { "value": "reprovado", "label": "Reprovado" },
    { "value": "aprovado", "label": "Aprovado" },
    { "value": "validacao_renda", "label": "Validação de Renda" },
    { "value": "renda_validada", "label": "Renda Validada" },
    { "value": "renda_nao_validada", "label": "Renda Não Validada" },
    { "value": "engenharia", "label": "Engenharia" },
    { "value": "formularios", "label": "Formulários" },
    { "value": "aguardando_reserva", "label": "Aguardando Reserva" },
    { "value": "conformidade", "label": "Conformidade" },
    { "value": "agendamento_agencia", "label": "Agendamento na Agência" },
    { "value": "itbi", "label": "ITBI" },
    { "value": "assinatura_contrato", "label": "Assinatura de Contrato" },
    { "value": "registro", "label": "Registro" },
    { "value": "finalizado", "label": "Finalizado" }
  ]
}
```

O frontend também aceita, por compatibilidade, uma resposta no formato `{ "statuses": [...] }` ou um array direto, mas o contrato preferido é `{ "items": [...] }`.

### Listagem

O frontend chama `GET /api/proposals?brokerUserId=<uuid>&page=<n>&pageSize=100&search=<texto>` com `Authorization: Bearer VITE_FORM_SUBMISSION_API_KEY`.

Os filtros de nome usam as colunas normalizadas `client_name_search` e `broker_name_search`, preenchidas automaticamente por trigger no banco. Isso preserva paginação e totalização enquanto torna a busca insensível a acentos e caixa.

Cada item da resposta deve incluir a situação quando disponível:

```ts
type ProposalListItem = {
  id: string
  proposalCode: string
  clientName: string
  brokerName: string
  propertyType: 'Novo' | 'Usado'
  createdAt: string
  documentsCount: number
  status?: ProposalStatus
}
```

Quando `status` não vem do backend, o frontend trata a proposta como `em_analise` para compatibilidade.

### Alteração de situação

Administradores podem alterar a situação pelo kanban ou pelo detalhe da proposta. O frontend envia `PATCH /api/proposals/:proposalId`:

```json
{
  "brokerUserId": "uuid-do-usuario-logado",
  "status": "aprovado"
}
```

Valores aceitos pelo frontend seguem a sequência retornada em `GET /api/proposals/statuses`, de `em_analise` até `finalizado`. O backend aplica a regra de permissão para permitir essa mutação apenas para admin.

Listagem:

```http
GET /api/proposals?brokerUserId=<uuid>&page=1&pageSize=100&search=texto
```

Detalhe:

```http
GET /api/proposals/:proposalId?brokerUserId=<uuid>
```

Edição da proposta:

```http
PATCH /api/proposals/:proposalId
```

Payload: `brokerUserId`, dados do cliente, dados do imóvel, `additionalInfo` e `formData` atualizado.

Situação:

```http
PATCH /api/proposals/:proposalId
```

Payload: `brokerUserId` e `status`, usando um dos valores documentados em **Status disponíveis**.

Documentos:

| Ação | Endpoint |
|------|----------|
| Upload adicional | `POST /api/proposals/:proposalId/documents` |
| Renomear | `PATCH /api/proposals/:proposalId/documents/:documentId` |
| Excluir | `DELETE /api/proposals/:proposalId/documents/:documentId?brokerUserId=<uuid>` |
| Visualizar | `GET /api/proposals/:proposalId/documents/:documentId/view?brokerUserId=<uuid>` |
| Baixar zip | `GET /api/proposals/:proposalId/download?brokerUserId=<uuid>` |

Após editar, enviar, renomear ou excluir documentos, o frontend faz refetch do detalhe para refletir o estado persistido.

Uploads e comentários são permitidos ao proprietário, aos convidados vinculados à proposta e aos administradores em qualquer situação. Na exclusão, o backend compara `uploadedByUserId`: administradores podem remover qualquer arquivo, enquanto usuários com papel `broker` só podem remover os próprios. Documentos legados sem autor registrado são atribuídos ao proprietário da proposta para essa verificação.

## Contrato do cadastro CAIXA

Cliente em `src/pages/propostas/lib/caixaRegistrationApi.ts` (mesma base e chave de `VITE_FORM_SUBMISSION_API_URL`). Tabela completa de rotas, inclusive as do robô (chave própria `CAIXA_ROBOT_API_KEY`), no README do `effectus-backend`.

| Rota | Uso no site |
|------|-------------|
| `GET /api/proposals/:id/caixa-registration?brokerUserId=` | `{ enabled, registration }`; `registration` é `null` se a proposta ainda não passou pelo robô. Não-admin recebe só `status`/`statusLabel`/datas |
| `PATCH /api/proposals/:id/caixa-registration` `{ brokerUserId, data, sendToRobot }` | salva os campos (chaves iguais às do formulário da Caixa, ex.: `"Nome da Mãe"`) e recalcula `missingFields` |
| `POST /api/proposals/:id/caixa-registration/reextract` `{ brokerUserId }` | relê os documentos |
| `POST /api/proposals/:id/caixa-registration/reviewed` `{ brokerUserId }` | marca como conferido |
| `GET /api/proposals/:id/caixa-registration/screenshot?brokerUserId=` | PNG da última tela |
| `GET /api/proposals/:id/caixa-registration/itbi?brokerUserId=` | `{ espelho, warnings, data }` para o requerimento de ITBI: lê o espelho da proposta (PDF do SIOPI com "espelho" no nome) e completa o comprador com o Cadastro CAIXA. O PDF é preenchido no navegador (`lib/itbi/`, modelos em `public/itbi/`) |
| `GET/POST /api/laudo-consultations` e `/:id/comments\|attachments\|retry` | **Engenharia → Consulta de laudo** (`pages/engenharia/laudo/`, admin): matrícula + cartório vão para a fila do robô, que consulta o SIOPI e devolve valores, print e comentário |
| `GET /api/caixa-registrations/statuses?userId=&proposalIds=` | selos do quadro (o site manda lotes de 100 ids) |
| `GET /api/caixa-robot/status?userId=` | situação do robô |

Todas exceto o `GET` do pedido exigem admin.

## Permissionamento

### Perfis e fonte da verdade

| Perfil | Valor retornado em `/api/me` | Comportamento padrão |
|--------|------------------------------|----------------------|
| Corretor | `broker` | Visão padrão de corretor |
| Administrador | `admin` | Visão administrativa |

Lógica pura em `src/lib/auth/roles.ts`: `parseUserRole`, `hasRouteAccess`, helpers `isAdminRole` / `isCorretorRole`. O parser também entende `corretor` como alias legado para compatibilidade com dados antigos.

O contexto de auth expõe `currentUserProfile`, `role`, `isAdmin`, `isCorretor`, `profileError` e `refreshProfile` via `useAuth()`.

### Proteção de rotas (`ProtectedRoute`)

Um único guard cobre autenticação e restrição por grupo:

| Cenário | Configuração | Quem acessa |
|---------|--------------|-------------|
| Só autenticação | `<ProtectedRoute />` | Qualquer usuário logado |
| Só admin | `<ProtectedRoute allowedRoles={['admin']} />` | Administradores |
| Só corretor | `<ProtectedRoute allowedRoles={['broker']} />` | Corretores |
| Vários grupos | `<ProtectedRoute allowedRoles={['admin', 'broker']} />` | União dos grupos |
| Grupo futuro | Estender `UserRole` em `roles.ts` + `allowedRoles` na rota | Conforme definido |

Acesso negado por role: redirect para `/` com toast "Sem permissão" (`usePermissionDeniedToast` no dashboard).

Exemplos comentados em `src/routes/AppRoutes.tsx`. Rotas `/admin/*` ainda não existem.

**Fase 2:** itens de sidebar/nav devem usar `hasRouteAccess` para ocultar links inacessíveis.

### Escopo de propostas

- O frontend envia `brokerUserId` (`user.id`) nas consultas de listagem e detalhe.
- O backend é a fonte de verdade para filtrar propostas por usuário e permissões.
- O layout usa `currentUserProfile` para montar visão de corretor ou administrador no bootstrap e após refresh.
- Badge "Administrador" no header quando `isAdmin`; regras de dados devem continuar protegidas no backend.

### Promover usuário a admin

No Supabase Dashboard → **Authentication → Users** → selecionar usuário → **Edit** → **App Metadata**:

```json
{ "role": "admin" }
```

### Trigger: role padrão no signup

Rodar no SQL Editor do Supabase para definir `corretor` em todo cadastro novo:

```sql
CREATE OR REPLACE FUNCTION public.set_default_user_role()
RETURNS trigger AS $$
BEGIN
  NEW.raw_app_meta_data =
    COALESCE(NEW.raw_app_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', 'corretor');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created_set_role
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.set_default_user_role();
```

### Adicionar novo grupo (ex.: `supervisor`)

1. Incluir o valor em `KNOWN_ROLES` / `UserRole` em `src/lib/auth/roles.ts`.
2. Atribuir `app_metadata.role` no Supabase (manual ou trigger).
3. Proteger rotas com `<ProtectedRoute allowedRoles={['supervisor']} />`.

### Segurança

Guards de rota são **UX no frontend**. Ao integrar dados reais, reforçar permissões com RLS/policies no Supabase — o cliente não deve ser a única barreira.

> Segurança: `VITE_FORM_SUBMISSION_API_KEY` fica exposta no bundle do browser. Em produção, usar uma rota backend/proxy para chamar o servidor do bot com a chave somente no servidor.

## O que ainda não existe

- Rota dedicada de confirmação de e-mail
- Links reais para Termos de Uso / Política de Privacidade
- Rotas `/admin/*` e gestão de usuários
- Proxy backend para manter a API key do bot fora do bundle em produção
- Testes (Vitest)

## Próximos passos sugeridos

1. Proxy backend para envio ao bot sem expor API key no browser.
2. Vitest + React Testing Library.

## Referências

- [DEPLOY-SUPABASE.md](DEPLOY-SUPABASE.md)
- [README.md](../README.md)
- [AGENTS.md](../AGENTS.md)
- [DESIGN.md](../DESIGN.md)
