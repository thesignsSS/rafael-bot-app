-- Certidões emitidas pela Effectus (via Edge Function `certidoes` + Infosimples).
-- Rode este script uma vez no Supabase: Dashboard → SQL Editor → New query → Run.
-- É idempotente: pode rodar de novo sem quebrar nada.

create table if not exists public.certidoes (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('federal', 'trabalhista', 'fgts', 'estadual', 'municipal')),
  document text not null check (document ~ '^[0-9]{11}$|^[0-9]{14}$'),
  document_type text not null check (document_type in ('cpf', 'cnpj')),
  holder_name text,
  status text not null check (
    status in ('negativa', 'positiva_efeito_negativa', 'positiva', 'regular', 'irregular', 'processando', 'erro')
  ),
  status_detail text,
  control_code text,
  issued_at timestamptz,
  expires_at timestamptz,
  pdf_path text,
  pdf_content_type text,
  proposal_id text,
  requested_by uuid references auth.users (id) on delete set null,
  requested_by_name text,
  provider text not null default 'infosimples',
  provider_code integer,
  provider_price numeric(10, 2),
  provider_response jsonb,
  created_at timestamptz not null default now()
);

create index if not exists certidoes_document_type_idx
  on public.certidoes (document, type, created_at desc);
create index if not exists certidoes_requested_by_idx
  on public.certidoes (requested_by, created_at desc);
create index if not exists certidoes_proposal_idx
  on public.certidoes (proposal_id) where proposal_id is not null;

-- Leitura: cada usuário vê as que pediu; admin vê todas.
-- Escrita: só a Edge Function (service role), por isso não há policy de insert/update.
alter table public.certidoes enable row level security;

drop policy if exists "certidoes_select_own_or_admin" on public.certidoes;
create policy "certidoes_select_own_or_admin" on public.certidoes
  for select to authenticated
  using (
    requested_by = auth.uid()
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- Bucket privado para os PDFs. Download só por URL assinada gerada pela função.
insert into storage.buckets (id, name, public)
values ('certidoes', 'certidoes', false)
on conflict (id) do nothing;
