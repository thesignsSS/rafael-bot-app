-- Aviso no sino para administradores quando chega resposta de e-mail da proposta.
-- Recria o check com todos os tipos em uso mais `proposal_email_reply_received`. Idempotente.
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
      'chat_message'
    )
  );
