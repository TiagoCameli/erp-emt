"use client";

import * as React from "react";
import { Eye, Link2, Sparkles } from "lucide-react";

import { EmptyState, MoneyText } from "@/components/canonicos";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { casaBusca, textoPesquisavel } from "@/lib/busca";
import { formatarBRL, formatarData } from "@/lib/formatadores";
import { cn } from "@/lib/utils";
import {
  diasEntre,
  nomeConfereComCandidato,
  type Combinacao,
} from "@/modules/financeiro/conciliacao/casamento";
import type {
  CandidatoDoPainel,
  TransacaoPainel,
} from "@/modules/financeiro/conciliacao/painel";

/** Sem busca, a lista mostra o que foi pago até esta distância do movimento. */
export const JANELA_VARIOS_DIAS = 31;

/**
 * Os lançamentos que podem entrar num casamento de vários: pagos NESTA conta,
 * do mesmo sentido do movimento. Trocar conta ou dar baixa continua no casar
 * de um por um, que mostra o efeito na linha.
 */
export function candidatosParaVarios(
  transacao: TransacaoPainel,
  candidatos: readonly CandidatoDoPainel[],
): CandidatoDoPainel[] {
  const sentido = transacao.valor < 0 ? "debito" : "credito";
  return candidatos.filter(
    (c) => c.especie === "parcela" && c.grupo === "paga_na_conta" && c.sentido === sentido,
  );
}

/** Soma marcada e diferença para o extrato, em centavos para não errar. */
export function resumoDaMarcacao(
  transacao: TransacaoPainel,
  marcados: readonly CandidatoDoPainel[],
): { soma: number; banco: number; diferenca: number } {
  const soma = marcados.reduce((s, c) => s + Math.round(c.valor * 100), 0);
  const banco = Math.round(Math.abs(transacao.valor) * 100);
  return { soma: soma / 100, banco: banco / 100, diferenca: (banco - soma) / 100 };
}

function titulo(c: CandidatoDoPainel): string {
  const p = c.registro;
  return [p?.lancamentoNumero, p?.nome].filter(Boolean).join(" · ") || "Lançamento";
}

function detalhe(c: CandidatoDoPainel): string {
  const p = c.registro;
  if (!p) return "";
  const partes = [p.descricao];
  if (p.qtdParcelas > 1) partes.push(`parcela ${p.numeroParcela}/${p.qtdParcelas}`);
  return partes.filter(Boolean).join(" · ");
}

export interface CasarVariosProps {
  transacao: TransacaoPainel;
  candidatos: readonly CandidatoDoPainel[];
  combinacoes: readonly Combinacao<CandidatoDoPainel>[];
  busca: string;
  marcados: ReadonlySet<string>;
  onMarcadosChange: (ids: Set<string>) => void;
  onVerResumo: (lancamentoId: string) => void;
}

/**
 * Casar vários (05/12/2026): marca os lançamentos que, somados, são o
 * movimento. A soma e a diferença ficam à vista o tempo todo, e o Casar só
 * libera com a soma exata. Quando dois ou mais somam o valor, a combinação vem
 * sugerida para marcar de uma vez.
 */
export function CasarVarios({
  transacao,
  candidatos,
  combinacoes,
  busca,
  marcados,
  onMarcadosChange,
  onVerResumo,
}: CasarVariosProps) {
  const elegiveis = React.useMemo(
    () => candidatosParaVarios(transacao, candidatos),
    [transacao, candidatos],
  );
  const sugeridos = React.useMemo(
    () => new Set(combinacoes[0]?.candidatos.map((c) => c.id) ?? []),
    [combinacoes],
  );

  const lista = React.useMemo(() => {
    const termo = busca.trim();
    return elegiveis
      .map((c) => ({
        c,
        dias: diasEntre(c.data, transacao.dataMovimento),
        nome: nomeConfereComCandidato(transacao.memo, c),
      }))
      .filter((x) =>
        termo === ""
          ? x.dias <= JANELA_VARIOS_DIAS || marcados.has(x.c.id)
          : marcados.has(x.c.id) ||
            casaBusca(
              textoPesquisavel(
                titulo(x.c),
                detalhe(x.c),
                x.c.registro?.razaoSocial,
                x.c.registro?.numeroDocumento,
                x.c.registro?.apelidos,
                { valor: x.c.valor },
                { data: x.c.data },
              ),
              termo,
            ),
      )
      .sort(
        (a, b) =>
          Number(marcados.has(b.c.id)) - Number(marcados.has(a.c.id)) ||
          Number(sugeridos.has(b.c.id)) - Number(sugeridos.has(a.c.id)) ||
          Number(b.nome) - Number(a.nome) ||
          a.dias - b.dias,
      )
      .slice(0, 80);
  }, [elegiveis, busca, transacao, marcados, sugeridos]);

  const marcadosLista = elegiveis.filter((c) => marcados.has(c.id));
  const { soma, banco, diferenca } = resumoDaMarcacao(transacao, marcadosLista);
  const melhor = combinacoes[0];
  const sugestaoJaMarcada =
    !!melhor &&
    melhor.candidatos.length === marcados.size &&
    melhor.candidatos.every((c) => marcados.has(c.id));

  function alternar(id: string) {
    const novo = new Set(marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    onMarcadosChange(novo);
  }

  return (
    <div className="flex flex-col gap-2">
      {melhor && !sugestaoJaMarcada ? (
        <Alert>
          <Sparkles aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {melhor.candidatos.length} lançamentos somam {formatarBRL(banco)}:{" "}
              {melhor.candidatos
                .map((c) => c.registro?.lancamentoNumero ?? titulo(c))
                .join(" + ")}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onMarcadosChange(new Set(melhor.candidatos.map((c) => c.id)))}
            >
              Marcar sugestão
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        role="group"
        aria-label="Lançamentos pagos nesta conta"
        className="flex max-h-[44vh] flex-col gap-1.5 overflow-y-auto"
      >
        {lista.length === 0 ? (
          <EmptyState
            icone={Link2}
            titulo="Nada pago nesta conta para somar"
            descricao={
              busca
                ? "Nenhum lançamento pago nesta conta com esse texto."
                : `Nenhum lançamento pago nesta conta a até ${JANELA_VARIOS_DIAS} dias do movimento. Busque pelo nome ou número.`
            }
            className="py-8"
          />
        ) : (
          lista.map(({ c, dias, nome }) => {
            const ativo = marcados.has(c.id);
            const lancamentoId = c.registro?.lancamentoId;
            return (
              <div key={c.id} className="flex items-stretch gap-1.5">
                <label
                  className={cn(
                    "foco-anel flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-sm",
                    ativo ? "border-primary bg-primary/5" : "border-border hover:bg-surface",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={ativo}
                    onChange={() => alternar(c.id)}
                    className="foco-anel mt-1"
                    aria-label={`Marcar ${titulo(c)}`}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{titulo(c)}</span>
                      <MoneyText valor={c.valor} />
                    </span>
                    <span className="truncate text-legenda text-muted-foreground">
                      {detalhe(c) || "-"}
                    </span>
                    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-legenda">
                      <span className="tabular-nums text-muted-foreground">
                        Pago em {formatarData(c.data)}
                        {dias > 0 ? ` (${dias} ${dias === 1 ? "dia" : "dias"} de diferença)` : ""}
                      </span>
                      {nome ? (
                        <span className="text-status-aprovado">Nome confere com o extrato</span>
                      ) : null}
                      {sugeridos.has(c.id) ? (
                        <span className="text-status-pendente">Na sugestão</span>
                      ) : null}
                    </span>
                  </span>
                </label>
                {lancamentoId ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto"
                    onClick={() => onVerResumo(lancamentoId)}
                    aria-label="Ver resumo do lançamento"
                    title="Ver resumo do lançamento"
                  >
                    <Eye />
                    <span className="max-md:sr-only">Ver</span>
                  </Button>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-md border border-border bg-surface px-3 py-2 text-sm"
        aria-live="polite"
      >
        <span>
          {marcados.size} {marcados.size === 1 ? "marcado" : "marcados"} · soma{" "}
          <MoneyText valor={soma} />
        </span>
        <span className="text-muted-foreground">
          Extrato <MoneyText valor={banco} />
        </span>
        <span
          className={cn(
            "font-medium",
            diferenca === 0 && marcados.size >= 2 ? "text-status-aprovado" : "text-status-rejeitado",
          )}
        >
          {diferenca === 0
            ? marcados.size >= 2
              ? "Soma bate com o extrato"
              : "Marque ao menos dois"
            : `Diferença ${formatarBRL(Math.abs(diferenca))} (${diferenca > 0 ? "falta marcar" : "passou do extrato"})`}
        </span>
      </div>
    </div>
  );
}
