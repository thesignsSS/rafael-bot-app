-- Robô CAIXA Aqui: fila de cadastros de cliente e situação do robô.
-- Uma linha por proposta. Quem grava é o servidor do bot (service role); o
-- frontend lê pela API do bot, não direto do Supabase. Idempotente.

create table if not exists public.caixa_registration_jobs (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null unique references public.proposals (id) on delete cascade,
  client_cpf text not null default '',
  client_name text not null default '',
  -- extracting: lendo documentos | missing_data: faltam campos obrigatórios
  -- queued: na fila do robô | running: robô trabalhando
  -- completed: cadastro concluído (admin confere) | already_registered: CPF já tinha cadastro (não mexemos)
  -- blocked: cadastro bloqueado na Caixa | failed: erro | needs_review: tela desconhecida, conferir print
  status text not null default 'extracting'
    check (status in (
      'extracting',
      'missing_data',
      'queued',
      'running',
      'completed',
      'already_registered',
      'blocked',
      'failed',
      'needs_review'
    )),
  registration_data jsonb not null default '{}'::jsonb,
  missing_fields text[] not null default '{}',
  extraction_engine text,
  result_message text,
  screenshot_path text,
  attempts integer not null default 0,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  claimed_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists caixa_registration_jobs_status_created_idx
  on public.caixa_registration_jobs (status, created_at);

alter table public.caixa_registration_jobs enable row level security;

-- Uma única linha ('default'): último sinal de vida do robô no PC do escritório.
create table if not exists public.caixa_robot_status (
  id text primary key default 'default',
  -- ready: logado e esperando | busy: cadastrando | logged_out: sessão caiu, alguém precisa logar
  state text not null default 'logged_out'
    check (state in ('ready', 'busy', 'logged_out')),
  message text,
  robot_version text,
  last_seen_at timestamptz not null default now(),
  state_changed_at timestamptz not null default now()
);

alter table public.caixa_robot_status enable row level security;

-- Novos tipos de aviso no sino. Recria o check com a lista completa.
alter table public.notifications
  drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check
  check (
    type in (
      'proposal_submitted',
      'proposal_status_changed',
      'proposal_comment_added',
      'proposal_resubmitted',
      'proposal_collaborator_added',
      'proposal_invitation_received',
      'proposal_email_reply_received',
      'caixa_registration_completed',
      'caixa_registration_attention',
      'caixa_robot_session_lost',
      'chat_message'
    )
  );
