-- Dados bancários do fornecedor (21/12/2026).
--
-- Pedido do Tiago: o link de aprovação de pagamento tem que mostrar a chave Pix
-- ou a conta bancária para onde o dinheiro vai. O colaborador já tem esses
-- campos (20260724110001_colaborador_banco.sql); o fornecedor não tinha nenhum,
-- e a chave Pix vivia solta na observação da OC ("CHAVE PIX: ...").
--
-- Mesmas colunas e mesmo check do colaborador, para o destino do pagamento ser
-- montado igual dos dois lados. A tabela já tem grant de select/insert/update
-- por tabela para `authenticated` (20260612210002) e trigger de auditoria, que
-- cobrem as colunas novas sem nada a mais aqui.
--
-- Rollback:
--   alter table public.fornecedores drop constraint if exists fornecedores_tipo_conta_check;
--   alter table public.fornecedores
--     drop column if exists banco,
--     drop column if exists agencia,
--     drop column if exists conta,
--     drop column if exists tipo_conta,
--     drop column if exists chave_pix;

alter table public.fornecedores
  add column if not exists banco text,
  add column if not exists agencia text,
  add column if not exists conta text,
  add column if not exists tipo_conta text,
  add column if not exists chave_pix text;

alter table public.fornecedores
  add constraint fornecedores_tipo_conta_check
  check (tipo_conta is null or tipo_conta in ('corrente', 'poupanca'));

comment on column public.fornecedores.chave_pix is
  'Chave Pix para pagar o fornecedor. Aparece na aprovação de pagamento.';
comment on column public.fornecedores.conta is
  'Conta bancária do fornecedor (com dígito). Aparece na aprovação de pagamento.';
