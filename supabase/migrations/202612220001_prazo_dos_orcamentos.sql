-- Prazo de guarda dos orçamentos (LGPD; decisão do dono em 22/12/2026).
--
-- Orçamento que não virou pedido é apagado, com os arquivos, 6 meses depois do envio.
-- A equipe marca "Virou pedido" em Admin › Solicitações ou no balcão; o marcado fica guardado, porque a receita
-- de uma fórmula preparada tem prazo próprio (RDC Anvisa 67/2007, Anexo I, item 15.5.7).
-- Quem apaga é a função limpeza-orcamentos, chamada todo dia pelo GitHub (supabase-consulta-diaria.yml).
--
-- As solicitações anteriores a esta mudança não têm a marca. As mais antigas ganham 30 dias a partir de hoje,
-- para a equipe marcar as que viraram pedido antes da primeira exclusão.
-- Pode ser executada mais de uma vez: só preenche o que estiver vazio.

alter table public.solicitacoes
  add column if not exists virou_pedido_em timestamptz,
  add column if not exists virou_pedido_por text,
  add column if not exists apagar_em timestamptz;

alter table public.solicitacoes alter column apagar_em set default (now() + interval '6 months');

update public.solicitacoes
  set apagar_em = greatest(created_at + interval '6 months', now() + interval '30 days')
  where apagar_em is null;

alter table public.solicitacoes alter column apagar_em set not null;

create index if not exists solicitacoes_apagar_em_idx on public.solicitacoes (apagar_em)
  where virou_pedido_em is null;

comment on column public.solicitacoes.virou_pedido_em is 'Marcado pela equipe quando o orçamento vira pedido. Preenchido: a limpeza automática não apaga.';
comment on column public.solicitacoes.apagar_em is 'Data em que a limpeza automática apaga a solicitação e os arquivos, se não virou pedido.';
