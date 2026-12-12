-- Frete > Carretas EMT: o detalhe linha a linha do que entra no relatório.
--
-- PEDIDO DO TIAGO (12/12/2026): "tem que criar um painel que mostra todos os pagamentos feitos
-- que estão entrando no relatorio". A aba só tinha agregado (mês x carreta x categoria), e não
-- dava para conferir se uma compra (ex.: os pneus da Xapuri) entrou ou não.
--
-- Esta função devolve, uma linha por item, exatamente o que `fn_frete_carretas_emt` soma:
--   gasto ........ cada rateio do centro raiz e das etapas, de lançamento a pagar não cancelado
--                  e sem e_divida, no mês de competência (mesma regra do agregado);
--   parcela ...... cada parcela dos lançamentos e_divida com rateio nas carretas, na fração de
--                  cada carreta, no mês de vencimento;
--   diesel ....... cada saída de combustível não excluída com a placa de uma carreta, no mês do
--                  relógio de Rio Branco.
--
-- POR QUE DUAS PERMISSÕES
-- A função agregada nasceu prometendo "nenhuma descrição de lançamento, nenhum fornecedor"
-- (migration 20261001155959), para a aba não virar porta para o Financeiro. Esta devolve
-- descrição e fornecedor, então exige frete.carretas-emt/ver E financeiro.lancamentos/ver:
-- quem vê o detalhe aqui já veria o mesmo lançamento no Financeiro. Centro e transportadora
-- continuam fixos, sem parâmetro.

create or replace function public.fn_frete_carretas_emt_lancamentos()
returns table (
  origem text,
  chave text,
  lancamento_id uuid,
  numero text,
  centro_id uuid,
  placa text,
  mes text,
  data date,
  fornecedor text,
  descricao text,
  categoria text,
  status text,
  pago boolean,
  valor text,
  litros text
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
#variable_conflict use_column
declare
  -- "001 - Carretas EMT" (o mesmo da fn_frete_carretas_emt).
  c_raiz constant uuid := 'a39e45c0-aea5-4d98-aebd-814616b8551c';
begin
  if not (public.tem_permissao('frete.carretas-emt', 'ver')
          and public.tem_permissao('financeiro.lancamentos', 'ver')) then
    raise exception 'Sem permissão para ver os lançamentos das Carretas EMT.' using errcode = '42501';
  end if;

  return query
  with etapas as (
    select c.id,
           upper(substring(replace(c.nome, ' ', '') from '([A-Z]{3}[0-9][A-Z0-9][0-9]{2})')) as placa
    from public.centros_custo c
    where c.pai_id = c_raiz
  ), centros as (
    select e.id, e.placa from etapas e
    union all
    select c_raiz, null::text
  ), fatias as (
    select l.id as lancamento_id, r.centro_custo_id, sum(r.valor) / nullif(l.valor, 0) as fracao
    from public.lancamentos l
    join public.lancamento_rateios r on r.lancamento_id = l.id
    where l.e_divida and l.tipo = 'a_pagar' and l.status <> 'cancelado'
      and r.centro_custo_id in (select id from centros)
    group by l.id, l.valor, r.centro_custo_id
  )
  -- Gastos do Financeiro
  select 'gasto'::text,
         r.id::text,
         l.id,
         l.numero,
         r.centro_custo_id,
         ce.placa,
         to_char(l.mes_competencia, 'YYYY-MM'),
         coalesce(l.data_compra, l.data_vencimento),
         coalesce(fo.nome_fantasia, fo.razao_social),
         l.descricao,
         coalesce(cat.nome, 'Sem categoria'),
         l.status,
         l.status = 'pago',
         round(r.valor, 2)::text,
         null::text
  from public.lancamento_rateios r
  join public.lancamentos l on l.id = r.lancamento_id
  join centros ce on ce.id = r.centro_custo_id
  left join public.categorias_financeiras cat on cat.id = coalesce(r.categoria_id, l.categoria_id)
  left join public.fornecedores fo on fo.id = l.fornecedor_id
  where l.tipo = 'a_pagar' and l.status <> 'cancelado' and not l.e_divida

  union all

  -- Parcelas dos financiamentos, na fração da carreta
  select 'parcela',
         p.id::text || '-' || fa.centro_custo_id::text,
         l.id,
         l.numero,
         fa.centro_custo_id,
         ce.placa,
         to_char(p.data_vencimento, 'YYYY-MM'),
         p.data_vencimento,
         coalesce(fo.nome_fantasia, fo.razao_social),
         'Parcela ' || p.numero_parcela || coalesce(' de ' || (select count(*) from public.lancamento_parcelas q where q.lancamento_id = l.id), '')
           || coalesce(' - ' || l.descricao, ''),
         coalesce(cat.nome, 'Financiamento'),
         p.status,
         p.status = 'pago',
         round(p.valor * fa.fracao, 2)::text,
         null::text
  from fatias fa
  join public.lancamentos l on l.id = fa.lancamento_id
  join public.lancamento_parcelas p on p.lancamento_id = fa.lancamento_id
  join centros ce on ce.id = fa.centro_custo_id
  left join public.categorias_financeiras cat on cat.id = l.categoria_id
  left join public.fornecedores fo on fo.id = l.fornecedor_id

  union all

  -- Diesel do tanque, pela placa
  select 'diesel',
         s.id::text,
         null::uuid,
         null::text,
         e.id,
         e.placa,
         to_char(s.data at time zone 'America/Rio_Branco', 'YYYY-MM'),
         (s.data at time zone 'America/Rio_Branco')::date,
         null::text,
         coalesce(nullif(btrim(s.motorista), ''), null),
         'Diesel do tanque',
         null::text,
         null::boolean,
         round(s.valor_total, 2)::text,
         round(s.litros, 3)::text
  from public.combustivel_saidas s
  join etapas e on e.placa = upper(regexp_replace(coalesce(s.placa, ''), '[^A-Za-z0-9]', '', 'g'))
  where s.excluido_em is null and e.placa is not null;
end;
$function$;

comment on function public.fn_frete_carretas_emt_lancamentos() is
  'Carretas EMT: uma linha por gasto, parcela e abastecimento que entra no relatório. Exige frete.carretas-emt/ver e financeiro.lancamentos/ver.';

revoke all on function public.fn_frete_carretas_emt_lancamentos() from public, anon;
grant execute on function public.fn_frete_carretas_emt_lancamentos() to authenticated;
