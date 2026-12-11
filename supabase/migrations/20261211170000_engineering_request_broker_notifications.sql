-- Aviso no sino do corretor quando a etapa da solicitação de engenharia muda
-- ou quando alguém comenta nela.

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
      'engineering_request_submitted',
      'engineering_request_status_changed',
      'engineering_request_comment_added',
      'chat_message'
    )
  );
