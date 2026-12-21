-- Dados para pagamento no lançamento (21/12/2026).
--
-- Pedido do Tiago: "tem que ter um local nos lançamentos para inserir o pix ou
-- conta bancária para aparecer no link de aprovação ou qualquer outra forma de
-- pagamento". O cadastro do fornecedor (20261221150000) dá o destino padrão;
-- este campo é o destino DESTE pagamento e manda sobre o cadastro: chave Pix,
-- conta, linha digitável do boleto, o que for.
--
-- Texto livre de propósito: cobre qualquer forma de pagamento sem um campo por
-- forma.
--
-- Gravado por RPC própria, igual à conta bancária (fn_definir_conta_lancamento),
-- e não pelo fn_salvar_lancamento: lançamento nascido de OC não passa pelo
-- formulário, e é justamente a maior parte da fila de aprovação.
--
-- Trava: com parcela APROVADA aguardando pagamento, o destino não muda. Quem
-- aprovou viu um destino; trocar depois é liberar dinheiro para onde ninguém
-- aprovou (regra de ouro 8: desaprova, edita, reaprova).
--
-- Rollback:
--   drop function if exists public.fn_definir_dados_pagamento_lancamento(uuid, text);
--   alter table public.lancamentos drop constraint if exists lancamentos_dados_pagamento_tamanho;
--   alter table public.lancamentos drop column if exists dados_pagamento;

alter table public.lancamentos
  add column if not exists dados_pagamento text;

alter table public.lancamentos
  add constraint lancamentos_dados_pagamento_tamanho
  check (dados_pagamento is null or char_length(dados_pagamento) <= 500);

comment on column public.lancamentos.dados_pagamento is
  'Para onde vai o pagamento (Pix, conta, linha digitavel). Manda sobre o cadastro do fornecedor na aprovacao.';

create or replace function public.fn_definir_dados_pagamento_lancamento(
  p_lanc_id uuid,
  p_texto text
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  if not public.tem_permissao('financeiro.lancamentos', 'editar') then
    raise exception 'Sem permissao para editar lancamentos';
  end if;

  if not exists (select 1 from public.lancamentos l where l.id = p_lanc_id) then
    raise exception 'Lancamento nao encontrado';
  end if;

  if v_texto is not null and char_length(v_texto) > 500 then
    raise exception 'Use no maximo 500 caracteres nos dados para pagamento';
  end if;

  if exists (
    select 1 from public.lancamento_parcelas lp
    where lp.lancamento_id = p_lanc_id and lp.status = 'aprovado'
  ) then
    raise exception 'Ha parcela aprovada aguardando pagamento. Envie para revisao antes de trocar para onde vai o dinheiro';
  end if;

  update public.lancamentos
  set dados_pagamento = v_texto
  where id = p_lanc_id
    and dados_pagamento is distinct from v_texto;
end;
$$;

revoke all on function public.fn_definir_dados_pagamento_lancamento(uuid, text) from public;
revoke all on function public.fn_definir_dados_pagamento_lancamento(uuid, text) from anon;
grant execute on function public.fn_definir_dados_pagamento_lancamento(uuid, text) to authenticated;
