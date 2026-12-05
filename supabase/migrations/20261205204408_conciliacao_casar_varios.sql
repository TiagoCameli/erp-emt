-- Aplicada em produção pelo MCP (apply_migration) em 2026-12-05, versão
-- 20261205204408 no ledger, depois de ensaio em transação desfeita com a
-- prova supabase/provas/conciliacao_casar_varios.sql (7 de 7). Este arquivo é
-- o registro versionado; NÃO rode `supabase db push` neste projeto.
--
-- Conciliacao: casar UM movimento do extrato com VARIOS lancamentos do app
-- (pedido do Tiago, 05/12/2026).
--
-- Caso real: BB 102.124-9, 26/11/2026, "TRANSFERENCIA ENVIADA - 26/11 09:23
-- IZETE DE CASTRO MELO" R$ 10.500,00. No app a folha gerou dois lancamentos
-- pagos no mesmo dia: salario R$ 8.000,00 (LAN-2026-8575) e gratificacao
-- R$ 2.500,00 (LAN-2026-8576). O casamento era um para um, entao o movimento
-- ficava em "Faltam no app" e os dois lancamentos em "No app, fora do banco".
--
-- COMO: o movimento e DESDOBRADO em partes, uma por lancamento. Cada parte e
-- uma linha de extrato_transacoes com `desdobrado_de` apontando o movimento
-- original, o valor do lancamento e o vinculo um para um de sempre
-- (`parcela_id`). O original fica conciliado, sem vinculo proprio.
--
-- POR QUE ASSIM, e nao uma tabela de vinculos: umas 25 funcoes decidem "esta
-- parcela ja esta conciliada" por `extrato_transacoes.parcela_id` (excluir
-- lancamento, estornar pagamento, reparcelar, desaprovar folha, trocar conta,
-- trava de data...). Com a parte usando o mesmo vinculo, todas continuam
-- valendo sem mudar uma linha. O que muda e so o lado do EXTRATO, que agora
-- ignora as partes onde soma ou conta movimento do banco:
--   - saldo do banco encadeado (fn_conciliacao_saldo_banco_interno);
--   - lista do painel (as partes vem dentro do original, em `partes`);
--   - contagem por importacao (fn_conciliacao_importacoes);
--   - debitos oferecidos para devolucao de fornecedor.
-- A parte nao tem fitid nem chave_dedup: reimportar o OFX continua
-- reconhecendo o movimento original.
--
-- Regras do casamento multiplo: 2 ou mais parcelas, todas PAGAS NESTA conta,
-- do mesmo sentido do movimento, livres, e a soma exata (sem ajuste de
-- centavo). Trocar conta ou dar baixa continua no casar de um por um.
-- Desfazer por qualquer parte desfaz o movimento inteiro.
--
-- As funcoes existentes sao alteradas por troca de trecho sobre a definicao
-- VIVA (pg_get_functiondef), e cada troca exige achar o trecho exatamente uma
-- vez: se o banco divergir do esperado, a migration aborta inteira.

-- -------------------------------------------------------------
-- 1. Coluna e trava
-- -------------------------------------------------------------
alter table public.extrato_transacoes
  add column if not exists desdobrado_de uuid references public.extrato_transacoes(id) on delete cascade;

comment on column public.extrato_transacoes.desdobrado_de is
  'Parte de um movimento casado com varios lancamentos: aponta o movimento original do extrato. Nao entra em saldo nem em contagem do banco.';

create index if not exists idx_extrato_transacoes_desdobrado_de
  on public.extrato_transacoes (desdobrado_de) where desdobrado_de is not null;

create or replace function public.fn_extrato_parte_imutavel()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if old.desdobrado_de is not null and (
       new.desdobrado_de is distinct from old.desdobrado_de
    or new.parcela_id is distinct from old.parcela_id
    or new.conciliada is distinct from old.conciliada
    or new.valor is distinct from old.valor
    or new.transferencia_id is distinct from old.transferencia_id
    or new.estorno_par_id is distinct from old.estorno_par_id
    or new.cartao_fatura_id is distinct from old.cartao_fatura_id) then
    raise exception 'Esta linha e parte de um movimento casado com varios lancamentos: desfaca pelo movimento do extrato';
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_extrato_parte_imutavel() from public, anon, authenticated;

drop trigger if exists trg_extrato_parte_imutavel on public.extrato_transacoes;
create trigger trg_extrato_parte_imutavel
  before update on public.extrato_transacoes
  for each row execute function public.fn_extrato_parte_imutavel();

-- -------------------------------------------------------------
-- 2. Casar varios
-- -------------------------------------------------------------
create or replace function public.fn_conciliacao_casar_varios(p_transacao_id uuid, p_parcela_ids uuid[])
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_t public.extrato_transacoes;
  v_p record;
  v_soma numeric(14, 2) := 0;
  v_banco numeric(14, 2);
  v_qtd int;
  v_quem uuid := (select auth.uid());
begin
  if not public.tem_permissao('financeiro.conciliacao', 'editar') then
    raise exception 'Sem permissao para conciliar';
  end if;

  select * into v_t from public.extrato_transacoes where id = p_transacao_id for update;
  if v_t.id is null then raise exception 'Movimento do extrato nao encontrado'; end if;
  if v_t.desdobrado_de is not null then raise exception 'Esta linha ja e parte de outro movimento'; end if;
  if v_t.conciliada then raise exception 'Este movimento ja esta conciliado'; end if;
  perform public.fn_conciliacao_exigir_mes_aberto(v_t.conta_bancaria_id, v_t.data_movimento);

  select count(distinct x) into v_qtd from unnest(coalesce(p_parcela_ids, '{}')) x;
  if v_qtd < 2 then
    raise exception 'Marque ao menos dois lancamentos (um so e o casar comum)';
  end if;
  if v_qtd <> cardinality(p_parcela_ids) then
    raise exception 'O mesmo lancamento foi marcado duas vezes';
  end if;

  for v_p in
    select p.id, p.status, p.conta_bancaria_id, p.valor_liquido, l.tipo, l.status as status_lanc, l.numero
    from public.lancamento_parcelas p
    join public.lancamentos l on l.id = p.lancamento_id
    where p.id = any (p_parcela_ids)
    order by p.id
    for update of p
  loop
    if v_p.status_lanc = 'cancelado' then
      raise exception 'O lancamento % esta cancelado', v_p.numero;
    end if;
    if v_p.status <> 'pago' or v_p.conta_bancaria_id is distinct from v_t.conta_bancaria_id then
      raise exception 'O lancamento % nao esta pago nesta conta: no casamento de varios so entra o que ja foi pago aqui', v_p.numero;
    end if;
    if (v_t.tipo = 'credito') <> (v_p.tipo = 'a_receber') then
      raise exception 'Credito so casa com recebimento, e debito so com pagamento (%)', v_p.numero;
    end if;
    if exists (select 1 from public.extrato_transacoes e where e.parcela_id = v_p.id)
       or exists (select 1 from public.cartao_fatura_parcelas fp where fp.parcela_id = v_p.id) then
      raise exception 'O lancamento % ja esta conciliado com outro movimento', v_p.numero;
    end if;
    v_soma := v_soma + round(v_p.valor_liquido, 2);
  end loop;

  if (select count(*) from public.lancamento_parcelas where id = any (p_parcela_ids)) <> v_qtd then
    raise exception 'Algum lancamento marcado nao foi encontrado';
  end if;

  v_banco := round(abs(v_t.valor), 2);
  if v_soma <> v_banco then
    raise exception 'A soma marcada (R$ %) nao bate com o extrato (R$ %): diferenca de R$ %',
      public.fn_conciliacao_brl(v_soma), public.fn_conciliacao_brl(v_banco),
      public.fn_conciliacao_brl(abs(v_banco - v_soma));
  end if;

  insert into public.extrato_transacoes (
    extrato_id, conta_bancaria_id, data_movimento, valor, tipo, memo,
    conciliada, parcela_id, conciliado_por, conciliado_em, conciliacao_automatica, desdobrado_de)
  select v_t.extrato_id, v_t.conta_bancaria_id, v_t.data_movimento,
         case when v_t.tipo = 'debito' then -round(p.valor_liquido, 2) else round(p.valor_liquido, 2) end,
         v_t.tipo, v_t.memo,
         true, p.id, v_quem, now(), false, v_t.id
  from public.lancamento_parcelas p
  where p.id = any (p_parcela_ids);

  update public.extrato_transacoes
     set conciliada = true, conciliado_por = v_quem, conciliado_em = now(),
         conciliacao_automatica = false
   where id = v_t.id;
end;
$function$;

revoke all on function public.fn_conciliacao_casar_varios(uuid, uuid[]) from public, anon;
grant execute on function public.fn_conciliacao_casar_varios(uuid, uuid[]) to authenticated;

-- -------------------------------------------------------------
-- 3. Funcoes existentes: troca de trecho sobre a definicao viva
-- -------------------------------------------------------------
create or replace function pg_temp.trocar_trecho(p_funcao regprocedure, p_de text, p_para text)
returns void
language plpgsql
as $function$
declare
  v_def text := pg_get_functiondef(p_funcao);
  v_padrao text;
  v_qtd int;
begin
  -- O trecho vira regex: caracteres especiais escapados e qualquer sequencia
  -- de espacos casando com qualquer sequencia de espacos.
  v_padrao := regexp_replace(btrim(p_de), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g');
  v_padrao := regexp_replace(v_padrao, '\s+', '\\s+', 'g');
  select count(*) into v_qtd from regexp_matches(v_def, v_padrao, 'g');
  if v_qtd <> 1 then
    raise exception 'Trecho esperado em % achado % vezes (esperava 1): %', p_funcao, v_qtd, left(p_de, 80);
  end if;
  execute regexp_replace(v_def, v_padrao, replace(p_para, '\', '\\'));
end;
$function$;

-- 3a. Painel: as partes saem da lista e vem dentro do movimento original.
select pg_temp.trocar_trecho(
  'public.fn_conciliacao_painel(uuid, date, date)',
  $de$and t.data_movimento between p_inicio and p_fim
    ), '[]'::jsonb),$de$,
  $para$and t.data_movimento between p_inicio and p_fim
        and t.desdobrado_de is null
    ), '[]'::jsonb),$para$);

select pg_temp.trocar_trecho(
  'public.fn_conciliacao_painel(uuid, date, date)',
  $de$'encargos', cf.encargos) end$de$,
  $para$'encargos', cf.encargos) end,
        -- Casamento de varios (05/12/2026): os lancamentos que somam o movimento.
        'partes', (
          select jsonb_agg(jsonb_build_object(
            'id', c.id, 'valor', c.valor,
            'parcela', jsonb_build_object(
              'id', ci.id, 'lancamentoId', ci.lancamento_id, 'lancamentoNumero', ci.lancamento_numero,
              'descricao', ci.descricao, 'nome', ci.nome, 'numeroParcela', ci.numero_parcela,
              'valorLiquido', ci.valor_liquido, 'dataPagamento', ci.data_pagamento,
              'apelidos', to_jsonb(ci.apelidos))
          ) order by c.created_at, c.id)
          from public.extrato_transacoes c
          join parcela_info ci on ci.id = c.parcela_id
          where c.desdobrado_de = t.id)$para$);

-- 3b. Saldo do banco: soma so o que o banco movimentou (sem as partes).
select pg_temp.trocar_trecho(
  'public.fn_conciliacao_saldo_banco_interno(uuid, date)',
  $de$and t.data_movimento > v_lo and t.data_movimento <= v_hi;$de$,
  $para$and t.data_movimento > v_lo and t.data_movimento <= v_hi
      and t.desdobrado_de is null;$para$);

-- 3c. Contagem por importacao.
select pg_temp.trocar_trecho(
  'public.fn_conciliacao_importacoes()',
  $de$from public.extrato_transacoes t where t.extrato_id = e.id$de$,
  $para$from public.extrato_transacoes t where t.extrato_id = e.id and t.desdobrado_de is null$para$);

-- 3d. Devolucao de fornecedor nao oferece parte de movimento desdobrado.
select pg_temp.trocar_trecho(
  'public.fn_conciliacao_debitos_para_devolucao(uuid)',
  $de$and t.tipo = 'debito' and t.conciliada$de$,
  $para$and t.tipo = 'debito' and t.conciliada
      and t.desdobrado_de is null$para$);

-- 3e. Desfazer: por qualquer parte, desfaz o movimento inteiro.
select pg_temp.trocar_trecho(
  'public.fn_desconciliar_transacao(uuid)',
  $de$r record;
begin$de$,
  $para$r record;
  v_mae uuid;
begin$para$);

select pg_temp.trocar_trecho(
  'public.fn_desconciliar_transacao(uuid)',
  $de$if not public.tem_permissao('financeiro.conciliacao', 'editar') then raise exception 'Sem permissao para conciliar'; end if;$de$,
  $para$if not public.tem_permissao('financeiro.conciliacao', 'editar') then raise exception 'Sem permissao para conciliar'; end if;
  -- Casamento de varios (05/12/2026): desfazer por qualquer parte desfaz o
  -- movimento inteiro. As partes saem; o original volta para "faltam no app".
  select coalesce(desdobrado_de, id) into v_mae from public.extrato_transacoes where id = p_transacao_id;
  if v_mae is not null then p_transacao_id := v_mae; end if;
  if exists (select 1 from public.extrato_transacoes where desdobrado_de = p_transacao_id) then
    select conta_bancaria_id, data_movimento into v_conta, v_data
      from public.extrato_transacoes where id = p_transacao_id;
    perform public.fn_conciliacao_exigir_mes_aberto(v_conta, v_data);
    delete from public.extrato_transacoes where desdobrado_de = p_transacao_id;
    update public.extrato_transacoes
       set conciliada = false, conciliado_por = null, conciliado_em = null,
           conciliacao_automatica = false, confira_confirmado_em = null, confira_confirmado_por = null
     where id = p_transacao_id;
    return;
  end if;$para$);

drop function pg_temp.trocar_trecho(regprocedure, text, text);
