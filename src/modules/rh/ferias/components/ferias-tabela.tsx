"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, Palmtree, Plus } from "lucide-react";
import { toast } from "@/components/canonicos/toast";

import {
  colunaNumero,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FiltroBusca,
  FiltroPeriodo,
  FiltroSelectMulti,
  MoneyText,
  StatusBadge,
} from "@/components/canonicos";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { formatarData } from "@/lib/formatadores";
import { removerFerias } from "@/modules/rh/ferias/actions";
import type {
  FeriasLista,
  SituacaoFerias,
} from "@/modules/rh/ferias/queries";
import {
  ROTULO_STATUS_FERIAS,
  STATUS_FERIAS,
} from "@/modules/rh/ferias/schemas";
import { STATUS_RECIBO_INFO } from "@/modules/rh/ferias/recibo-formato";
import { noPeriodo } from "@/modules/rh/_shared/filtros";
import { filtrarFacetado, juntarSelecao, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import type { ColaboradorOpcao } from "@/modules/rh/_shared/queries";
import { FeriasFormDrawer } from "./ferias-form-drawer";
import { useFiltroSessao } from "@/components/canonicos/use-filtro-sessao";

const OPCOES_STATUS = STATUS_FERIAS.map((status) => ({
  valor: status,
  rotulo: ROTULO_STATUS_FERIAS[status],
}));

export interface FeriasTabelaProps {
  ferias: FeriasLista[];
  colaboradores: ColaboradorOpcao[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
}

/** Mapeia a situação no status do badge e no rótulo pt-BR. */
const SITUACAO_BADGE: Record<
  SituacaoFerias,
  { status: "rejeitado" | "pendente_aprovacao" | "aprovado"; rotulo: string }
> = {
  vencida: { status: "rejeitado", rotulo: "Vencida" },
  a_vencer: { status: "pendente_aprovacao", rotulo: "A vencer" },
  ok: { status: "aprovado", rotulo: "Em dia" },
  gozada: { status: "aprovado", rotulo: "Gozada" },
};

const OPCOES_SITUACAO = [
  { valor: "vencida", rotulo: "Vencidas" },
  { valor: "a_vencer", rotulo: "A vencer" },
  { valor: "ok", rotulo: "Em dia" },
  { valor: "gozada", rotulo: "Gozadas" },
];

/**
 * Listagem de férias: busca por colaborador, filtro por situação, criação,
 * edição e exclusão no drawer. Mostra a situação calculada na leitura (limite
 * de gozo = fim do período aquisitivo + 12 meses).
 */
export function FeriasTabela({
  ferias,
  colaboradores,
  podeCriar,
  podeEditar,
  podeExcluir,
}: FeriasTabelaProps) {
  const [busca, setBusca] = useFiltroSessao("busca", "");
  const [situacao, setSituacao] = useFiltroSessao("situacao", "");
  const [colaboradorId, setColaboradorId] = useFiltroSessao("colaboradorId", "");
  const [status, setStatus] = useFiltroSessao("status", "");
  const [gozoDe, setGozoDe] = useFiltroSessao("gozoDe", "");
  const [gozoAte, setGozoAte] = useFiltroSessao("gozoAte", "");
  const [limiteDe, setLimiteDe] = useFiltroSessao("limiteDe", "");
  const [limiteAte, setLimiteAte] = useFiltroSessao("limiteAte", "");

  const router = useRouter();
  const [drawerAberto, setDrawerAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<FeriasLista | null>(null);

  const [confirmarAberto, setConfirmarAberto] = React.useState(false);
  const [aExcluir, setAExcluir] = React.useState<FeriasLista | null>(null);

  function abrirNovo() {
    setEmEdicao(null);
    setDrawerAberto(true);
  }

  function abrirEdicao(registro: FeriasLista) {
    setEmEdicao(registro);
    setDrawerAberto(true);
  }

  function pedirExclusao(registro: FeriasLista) {
    setAExcluir(registro);
    setConfirmarAberto(true);
  }

  async function confirmarExclusao() {
    if (!aExcluir) return;
    const resultado = await removerFerias(aExcluir.id);
    if ("erro" in resultado) {
      toast.error(resultado.erro);
      return;
    }
    toast.success("Férias excluídas");
  }

  const opcoesColaborador = React.useMemo(
    () =>
      colaboradores.map((colaborador) => ({
        valor: colaborador.id,
        rotulo: colaborador.nome,
      })),
    [colaboradores],
  );

  // Filtro em memória: a tela carrega todos os períodos (sem paginação
  // server-side), então o total exibido continua sendo o total real. Facetado:
  // situação, colaborador e status só oferecem o que existe na lista filtrada
  // pelos outros (ver `_shared/filtros-facetados`).
  const { linhas: dados, opcoes } = React.useMemo(() => {
    return filtrarFacetado(
      ferias,
      {
        situacao: {
          selecionados: selecaoMulti(situacao),
          chave: (item) => item.situacao,
        },
        colaborador: {
          selecionados: selecaoMulti(colaboradorId),
          chave: (item) => item.colaboradorId,
        },
        status: { selecionados: selecaoMulti(status), chave: (item) => item.status },
      },
      [
        // Período só programado (sem gozo marcado) sai da lista quando o usuário
        // pede uma janela de gozo: sem data de início, não é resposta.
        (item) => noPeriodo(item.dataInicio, gozoDe, gozoAte),
        (item) => noPeriodo(item.limiteGozo, limiteDe, limiteAte),
        // Busca universal (src/lib/busca.ts): tudo o que a linha carrega. O
        // líquido só entra com recibo: sem ele é zero e casaria "0,00" à toa.
        (item) =>
          casaBusca(
            textoPesquisavel(
              item.colaboradorNome,
              item.observacao,
              ROTULO_STATUS_FERIAS[item.status],
              SITUACAO_BADGE[item.situacao].rotulo,
              STATUS_RECIBO_INFO[item.statusRecibo].rotulo,
              item.statusRecibo !== "sem_recibo" && { valor: item.valorLiquido },
              { data: item.periodoAquisitivoInicio },
              { data: item.periodoAquisitivoFim },
              { data: item.dataInicio },
              { data: item.dataFim },
              { data: item.limiteGozo },
            ),
            busca,
          ),
      ],
    );
  }, [
    ferias,
    busca,
    situacao,
    colaboradorId,
    status,
    gozoDe,
    gozoAte,
    limiteDe,
    limiteAte,
  ]);

  const podeAgir = podeEditar || podeExcluir;

  const colunas = React.useMemo<ColumnDef<FeriasLista, unknown>[]>(() => {
    const base: ColumnDef<FeriasLista, unknown>[] = [
      {
        accessorKey: "colaboradorNome",
        header: "Colaborador",
        cell: ({ row }) => (
          <span className="font-medium">{row.original.colaboradorNome}</span>
        ),
      },
      {
        id: "periodoAquisitivo",
        header: "Período aquisitivo",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatarData(row.original.periodoAquisitivoInicio)} a{" "}
            {formatarData(row.original.periodoAquisitivoFim)}
          </span>
        ),
      },
      {
        id: "gozo",
        header: "Gozo",
        cell: ({ row }) =>
          row.original.dataInicio ? (
            <span className="tabular-nums">
              {formatarData(row.original.dataInicio)}
              {row.original.dataFim
                ? ` a ${formatarData(row.original.dataFim)}`
                : ""}
            </span>
          ) : (
            <span className="text-muted-foreground">A programar</span>
          ),
      },
      // Secundária: quase sempre 30, e o gozo já mostra o intervalo real.
      colunaNumero<FeriasLista>("dias", "Dias", {
        meta: { ocultaPorPadrao: true },
      }),
      {
        accessorKey: "limiteGozo",
        header: "Limite de gozo",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatarData(row.original.limiteGozo)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        // Secundária: a coluna Situação já diz o que cobra ação (vencida, a
        // vencer, em dia); o status é o estado do registro.
        meta: { ocultaPorPadrao: true },
        cell: ({ row }) => (
          <span>{ROTULO_STATUS_FERIAS[row.original.status]}</span>
        ),
      },
      {
        accessorKey: "situacao",
        header: "Situação",
        cell: ({ row }) => {
          const config = SITUACAO_BADGE[row.original.situacao];
          return <StatusBadge status={config.status} rotulo={config.rotulo} />;
        },
      },
      {
        // O estado do PAGAMENTO, independente da Situação, que é do GOZO.
        // Aprovado mostra o valor em vez do badge: a partir dali o que
        // interessa é quanto virou conta a pagar, e o badge já está repetido
        // na tela do recibo.
        accessorKey: "statusRecibo",
        header: "Recibo",
        meta: { alinharDireita: true },
        cell: ({ row }) => {
          const registro = row.original;
          if (registro.statusRecibo === "sem_recibo") {
            return <span className="text-muted-foreground">Sem recibo</span>;
          }
          if (registro.statusRecibo === "aprovado") {
            return <MoneyText valor={registro.valorLiquido} />;
          }
          const info = STATUS_RECIBO_INFO[registro.statusRecibo];
          return <StatusBadge status={info.badge} rotulo={info.rotulo} />;
        },
      },
    ];

    if (!podeAgir) return base;

    base.push({
      id: "acoes",
      header: "",
      meta: { alinharDireita: true, fixa: true, rotulo: "Ações" },
      cell: ({ row }) => {
        const registro = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Ações de ${registro.colaboradorNome}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeEditar ? (
                <DropdownMenuItem onSelect={() => abrirEdicao(registro)}>
                  Editar
                </DropdownMenuItem>
              ) : null}
              {podeExcluir ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => pedirExclusao(registro)}
                >
                  Excluir
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    });

    return base;
  }, [podeAgir, podeEditar, podeExcluir]);

  return (
    <>
      <DataTable
        idTabela="rh.ferias"
        columns={colunas}
        data={dados}
        // Linha COM recibo abre a tela do recibo, onde o dinheiro é digitado e
        // aprovado. Linha sem recibo segue abrindo o drawer de cadastro: levar
        // para uma tela de recibo vazia seria um clique a mais para voltar.
        onRowClick={(registro) =>
          registro.statusRecibo === "sem_recibo"
            ? podeEditar
              ? abrirEdicao(registro)
              : undefined
            : router.push(
                `/rh/decimo-terceiro-e-ferias/ferias/${registro.id}`,
              )
        }
        filtros={[
          {
            id: "busca",
            rotulo: "Busca",
            fixo: true,
            // Entra no "Limpar filtros": sem isto o botão limpa os seletores e
            // deixa o texto da busca filtrando a lista.
            temValor: busca !== "",
            onLimpar: () => setBusca(""),
            elemento: (
              <FiltroBusca
                valor={busca}
                onValorChange={setBusca}
                placeholder="Colaborador, situação, valor ou data"
              />
            ),
          },
          {
            id: "situacao",
            rotulo: "Situação",
            temValor: situacao !== "",
            onLimpar: () => setSituacao(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(situacao)}
                onValoresChange={(valores) => setSituacao(juntarSelecao(valores))}
                opcoes={opcoes("situacao", OPCOES_SITUACAO)}
                placeholder="Situação"
                todosRotulo="Todas as situações"
              />
            ),
          },
          {
            id: "colaborador",
            rotulo: "Colaborador",
            ocultoPorPadrao: true,
            temValor: colaboradorId !== "",
            onLimpar: () => setColaboradorId(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(colaboradorId)}
                onValoresChange={(valores) => setColaboradorId(juntarSelecao(valores))}
                opcoes={opcoes("colaborador", opcoesColaborador)}
                placeholder="Colaborador"
                todosRotulo="Todos os colaboradores"
                className="max-w-56"
              />
            ),
          },
          {
            id: "status",
            rotulo: "Status do registro",
            ocultoPorPadrao: true,
            temValor: status !== "",
            onLimpar: () => setStatus(""),
            elemento: (
              <FiltroSelectMulti
                valores={selecaoMulti(status)}
                onValoresChange={(valores) => setStatus(juntarSelecao(valores))}
                opcoes={opcoes("status", OPCOES_STATUS)}
                placeholder="Status"
                todosRotulo="Todos os status"
              />
            ),
          },
          {
            // "periodoGozo" e não "gozo": já existe uma coluna com id "gozo", e
            // ler a preferência salva fica mais fácil sem ids repetidos.
            id: "periodoGozo",
            rotulo: "Período de gozo",
            ocultoPorPadrao: true,
            temValor: gozoDe !== "" || gozoAte !== "",
            onLimpar: () => {
              setGozoDe("");
              setGozoAte("");
            },
            elemento: (
              <FiltroPeriodo
                de={gozoDe}
                ate={gozoAte}
                rotulo="Gozo"
                onPeriodoChange={(de, ate) => {
                  setGozoDe(de);
                  setGozoAte(ate);
                }}
              />
            ),
          },
          {
            id: "limite",
            rotulo: "Limite de gozo",
            ocultoPorPadrao: true,
            temValor: limiteDe !== "" || limiteAte !== "",
            onLimpar: () => {
              setLimiteDe("");
              setLimiteAte("");
            },
            elemento: (
              <FiltroPeriodo
                de={limiteDe}
                ate={limiteAte}
                rotulo="Limite"
                onPeriodoChange={(de, ate) => {
                  setLimiteDe(de);
                  setLimiteAte(ate);
                }}
              />
            ),
          },
        ]}
        emptyState={
          <EmptyState
            icone={Palmtree}
            titulo="Nenhuma férias encontrada"
            className="border-none bg-transparent"
            descricao="Registre os períodos aquisitivos e o gozo de férias por colaborador. O sistema alerta sobre férias vencidas e a vencer."
            acao={
              podeCriar ? (
                <Button type="button" size="sm" onClick={abrirNovo}>
                  <Plus />
                  Nova férias
                </Button>
              ) : undefined
            }
          />
        }
      />

      {podeEditar || podeCriar ? (
        <FeriasFormDrawer
          aberto={drawerAberto}
          onAbertoChange={setDrawerAberto}
          colaboradores={colaboradores}
          ferias={emEdicao}
        />
      ) : null}

      {podeExcluir ? (
        <ConfirmDialog
          aberto={confirmarAberto}
          onAbertoChange={setConfirmarAberto}
          titulo="Excluir férias"
          descricao={
            aExcluir
              ? `Excluir as férias de ${aExcluir.colaboradorNome}? Essa ação não pode ser desfeita.`
              : ""
          }
          textoConfirmar="Excluir"
          variante="destrutivo"
          onConfirmar={confirmarExclusao}
        />
      ) : null}
    </>
  );
}
