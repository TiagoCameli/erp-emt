"use client";

import { FilterBar, FiltroSelect, useFiltrosUrl, FiltroSelectMulti } from "@/components/canonicos";
import { restringirOpcoes, selecao, type FacetasPresentes, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { ROTULO_GRAVIDADE } from "@/modules/medicao/alertas/formato";
import type { FacetaAlertas } from "@/modules/medicao/alertas/queries";
import type { ContratoDoSeletor } from "@/modules/medicao/_shared/seletor-contrato";
import { escreverListaNaUrl } from "@/modules/financeiro/_shared/listas-na-url";

export interface AlertasFiltrosProps {
  contratos: ContratoDoSeletor[];
  contratoId: string;
  gravidade: string;
  /** Valores que existem nos alertas filtrados, por filtro (ver `facetasAlertas`). */
  facetas?: FacetasPresentes<FacetaAlertas>;
}

/** Contrato e gravidade, por `?contrato=` e `?gravidade=` na URL. Vazio é "Todos". */
export function AlertasFiltros({ contratos, contratoId, gravidade, facetas }: AlertasFiltrosProps) {
  const { setMuitos } = useFiltrosUrl();

  // Cada filtro só oferece o que existe com o outro aplicado (ver `_shared/filtros-facetados`).
  function facetar(id: FacetaAlertas, base: { valor: string; rotulo: string }[], valor: string) {
    if (!facetas) return base;
    return restringirOpcoes(base, new Set(facetas[id]), selecaoMulti(valor));
  }
  return (
    <FilterBar>
      <FiltroSelectMulti
        valores={selecaoMulti(contratoId)}
        onValoresChange={(valores) => setMuitos({ contrato: escreverListaNaUrl(valores) })}
        opcoes={facetar(
          "contrato",
          contratos.map((c) => ({ valor: c.id, rotulo: `${c.codigo} · ${c.nomeObra}` })),
          contratoId,
        )}
        todosRotulo="Todos os contratos"
        className="max-w-80"
      />
      <FiltroSelectMulti
        valores={selecaoMulti(gravidade)}
        onValoresChange={(valores) => setMuitos({ gravidade: escreverListaNaUrl(valores) })}
        opcoes={facetar(
          "gravidade",
          Object.entries(ROTULO_GRAVIDADE).map(([valor, rotulo]) => ({ valor, rotulo })),
          gravidade,
        )}
        todosRotulo="Todas as gravidades"
      />
    </FilterBar>
  );
}
