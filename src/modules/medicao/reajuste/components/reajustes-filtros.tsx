"use client";

import { FilterBar, FiltroSelect, useFiltrosUrl, FiltroSelectMulti } from "@/components/canonicos";
import { restringirOpcoes, selecao, type FacetasPresentes, selecaoMulti } from "@/modules/_shared/filtros-facetados";
import type { ContratoDoSeletor } from "@/modules/medicao/_shared/seletor-contrato";
import { ROTULO_FILTRO_SITUACAO_REAJUSTE } from "@/modules/medicao/reajuste/formato";
import type { FacetaReajustes } from "@/modules/medicao/reajuste/queries";
import { escreverListaNaUrl } from "@/modules/financeiro/_shared/listas-na-url";

export interface ReajustesFiltrosProps {
  contratos: ContratoDoSeletor[];
  contratoId: string;
  situacao: string;
  /** Valores que existem na aba filtrada, por filtro (ver `facetasReajustes`). */
  facetas?: FacetasPresentes<FacetaReajustes>;
}

/** Contrato e situação do reajuste, por `?contrato=` e `?situacao=` na URL. Vazio é "Todos". */
export function ReajustesFiltros({ contratos, contratoId, situacao, facetas }: ReajustesFiltrosProps) {
  const { setMuitos } = useFiltrosUrl();

  // Cada filtro só oferece o que existe com o outro aplicado (ver `_shared/filtros-facetados`).
  function facetar(id: FacetaReajustes, base: { valor: string; rotulo: string }[], valor: string) {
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
        valores={selecaoMulti(situacao)}
        onValoresChange={(valores) => setMuitos({ situacao: escreverListaNaUrl(valores) })}
        opcoes={facetar(
          "situacao",
          Object.entries(ROTULO_FILTRO_SITUACAO_REAJUSTE).map(([valor, rotulo]) => ({ valor, rotulo })),
          situacao,
        )}
        todosRotulo="Todas as situações"
      />
    </FilterBar>
  );
}
