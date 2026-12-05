-- Prova do casamento de UM movimento com VARIOS lancamentos (05/12/2026).
--
-- Caso real: BB 102.124-9, 26/11/2026, transferencia de R$ 10.500,00 para a
-- Izete, contra o salario (LAN-2026-8575, R$ 8.000,00) e a gratificacao
-- (LAN-2026-8576, R$ 2.500,00) da folha, pagos na mesma conta e dia.
--
-- Rodar dentro de begin/rollback, depois da migration
-- 20261205204408_conciliacao_casar_varios: termina sem erro quando tudo passa
-- e nao deixa nada gravado.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c66fca9f-5428-4fb9-855f-dcff548764df","role":"authenticated"}', true);

do $prova$
declare
  v_t uuid;
  v_conta uuid;
  v_sal uuid;
  v_grat uuid;
  v_outra uuid;
  v_saldo_antes jsonb;
  v_saldo_depois jsonb;
  v_imp_antes jsonb;
  v_imp_depois jsonb;
  v_painel jsonb;
  v_mov jsonb;
  v_n int;
  v_falhou boolean;
begin
  select t.id, t.conta_bancaria_id into v_t, v_conta
  from public.extrato_transacoes t
  where t.memo = 'TRANSFERÊNCIA ENVIADA - 26/11 09:23 IZETE DE CASTRO MELO'
    and t.data_movimento = '2026-11-26' and t.valor = -10500 and not t.conciliada;
  if v_t is null then raise exception 'Prova: movimento da Izete nao encontrado ou ja conciliado'; end if;

  select p.id into v_sal from public.lancamento_parcelas p join public.lancamentos l on l.id = p.lancamento_id
   where l.numero = 'LAN-2026-8575';
  select p.id into v_grat from public.lancamento_parcelas p join public.lancamentos l on l.id = p.lancamento_id
   where l.numero = 'LAN-2026-8576';
  if v_sal is null or v_grat is null then raise exception 'Prova: lancamentos da Izete nao encontrados'; end if;

  v_saldo_antes := public.fn_conciliacao_painel(v_conta, '2026-11-01', '2026-11-30')->'saldo';
  v_imp_antes := public.fn_conciliacao_importacoes();

  -- 1. Um so lancamento: recusa (isso e o casar comum).
  v_falhou := false;
  begin
    perform public.fn_conciliacao_casar_varios(v_t, array[v_sal]);
  exception when others then v_falhou := true;
  end;
  if not v_falhou then raise exception 'Prova 1: aceitou casar varios com um lancamento so'; end if;

  -- 2. Soma errada: recusa. Usa outra parcela paga nesta conta, livre.
  select p.id into v_outra
  from public.lancamento_parcelas p join public.lancamentos l on l.id = p.lancamento_id
  where p.status = 'pago' and p.conta_bancaria_id = v_conta and l.tipo = 'a_pagar'
    and p.id not in (v_sal, v_grat)
    and not exists (select 1 from public.extrato_transacoes e where e.parcela_id = p.id)
    and round(p.valor_liquido, 2) <> 2500
  limit 1;
  v_falhou := false;
  begin
    perform public.fn_conciliacao_casar_varios(v_t, array[v_sal, v_outra]);
  exception when others then v_falhou := true;
  end;
  if not v_falhou then raise exception 'Prova 2: aceitou soma diferente do extrato'; end if;

  -- 3. O caso certo casa: original conciliado, duas partes com os vinculos.
  perform public.fn_conciliacao_casar_varios(v_t, array[v_sal, v_grat]);
  if not (select conciliada from public.extrato_transacoes where id = v_t) then
    raise exception 'Prova 3: o movimento original nao ficou conciliado';
  end if;
  select count(*) into v_n from public.extrato_transacoes
   where desdobrado_de = v_t and conciliada and parcela_id in (v_sal, v_grat);
  if v_n <> 2 then raise exception 'Prova 3: esperava 2 partes, achei %', v_n; end if;
  if (select sum(valor) from public.extrato_transacoes where desdobrado_de = v_t) <> -10500 then
    raise exception 'Prova 3: as partes nao somam o movimento';
  end if;

  -- 4. Saldo do banco e contagem da importacao nao mudam.
  v_saldo_depois := public.fn_conciliacao_painel(v_conta, '2026-11-01', '2026-11-30')->'saldo';
  if v_saldo_depois->'banco' is distinct from v_saldo_antes->'banco' then
    raise exception 'Prova 4: o saldo do banco mudou de % para %', v_saldo_antes->'banco', v_saldo_depois->'banco';
  end if;
  v_imp_depois := public.fn_conciliacao_importacoes();
  if (select sum((x->>'inseridas')::int + (x->>'pendentes')::int) from jsonb_array_elements(v_imp_depois) x)
     is distinct from
     (select sum((x->>'inseridas')::int + (x->>'pendentes')::int) - 1 from jsonb_array_elements(v_imp_antes) x) then
    raise exception 'Prova 4: a contagem das importacoes nao fechou (deveria ter so um pendente a menos)';
  end if;

  -- 5. Painel: o original aparece casado com as duas partes; as partes nao
  --    aparecem soltas; os dois lancamentos saem de "fora do banco".
  v_painel := public.fn_conciliacao_painel(v_conta, '2026-11-01', '2026-11-30');
  select x into v_mov from jsonb_array_elements(v_painel->'transacoes') x where x->>'id' = v_t::text;
  if v_mov is null or not (v_mov->>'conciliada')::boolean or jsonb_array_length(v_mov->'partes') <> 2 then
    raise exception 'Prova 5: o painel nao mostra o movimento casado com 2 partes: %', v_mov;
  end if;
  if exists (select 1 from jsonb_array_elements(v_painel->'transacoes') x
             join public.extrato_transacoes c on c.id::text = x->>'id'
             where c.desdobrado_de is not null) then
    raise exception 'Prova 5: parte apareceu solta na lista do painel';
  end if;
  if exists (select 1 from jsonb_array_elements(v_painel->'pagasNaConta') x
             where x->>'id' in (v_sal::text, v_grat::text)) then
    raise exception 'Prova 5: lancamento casado continua em fora do banco';
  end if;

  -- 6. A parte nao se mexe por fora.
  v_falhou := false;
  begin
    update public.extrato_transacoes set parcela_id = null where desdobrado_de = v_t;
  exception when others then v_falhou := true;
  end;
  if not v_falhou then raise exception 'Prova 6: deixou soltar a parcela de uma parte'; end if;

  -- 7. Desfazer por uma parte desfaz tudo; o saldo continua igual.
  perform public.fn_desconciliar_transacao(
    (select id from public.extrato_transacoes where desdobrado_de = v_t limit 1));
  if (select conciliada from public.extrato_transacoes where id = v_t) then
    raise exception 'Prova 7: o original continuou conciliado';
  end if;
  if exists (select 1 from public.extrato_transacoes where desdobrado_de = v_t) then
    raise exception 'Prova 7: sobrou parte depois de desfazer';
  end if;
  v_painel := public.fn_conciliacao_painel(v_conta, '2026-11-01', '2026-11-30');
  select count(*) into v_n from jsonb_array_elements(v_painel->'pagasNaConta') x
   where x->>'id' in (v_sal::text, v_grat::text);
  if v_n <> 2 then raise exception 'Prova 7: os dois lancamentos nao voltaram para fora do banco'; end if;
  if v_painel->'saldo'->'banco' is distinct from v_saldo_antes->'banco' then
    raise exception 'Prova 7: o saldo do banco mudou depois de desfazer';
  end if;

  raise notice 'Prova do casamento de varios: 7 de 7 passaram (saldo do banco %)', v_saldo_antes->'banco';
end
$prova$;
