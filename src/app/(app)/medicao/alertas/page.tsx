import { notFound } from "next/navigation";

import { PageHeader } from "@/components/canonicos";
import { idSchema } from "@/lib/id";
import { getUsuarioLogado, temPermissao } from "@/lib/permissoes";
import { AlertasFiltros } from "@/modules/medicao/alertas/components/alertas-filtros";
import { AlertasTabela } from "@/modules/medicao/alertas/components/alertas-tabela";
import { ROTULO_GRAVIDADE } from "@/modules/medicao/alertas/formato";
import { carregarAlertas, facetasAlertas } from "@/modules/medicao/alertas/queries";
import { listarContratos } from "@/modules/medicao/contratos/queries";
import { lerListaDaUrl } from "@/modules/financeiro/_shared/listas-na-url";

const RECURSO = "medicao.alertas" as const;

function primeiro(valor: string | string[] | undefined): string {
  return (Array.isArray(valor) ? valor[0] : valor)?.trim() ?? "";
}

export default async function PaginaAlertas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const usuario = await getUsuarioLogado();
  if (!usuario || !temPermissao(usuario, RECURSO, "ver")) notFound();

  const params = await searchParams;
  // Marcação múltipla: `?contrato=a,b&gravidade=x,y`, só o que é válido passa.
  const contratoId = lerListaDaUrl(params.contrato, (v) => idSchema.safeParse(v).success).join(",");
  const gravidade = lerListaDaUrl(params.gravidade, (v) => Object.prototype.hasOwnProperty.call(ROTULO_GRAVIDADE, v)).join(",");

  const filtros = { contratoId: contratoId || undefined, gravidade: gravidade || undefined };
  const [contratos, alertas, facetas] = await Promise.all([
    listarContratos({}),
    carregarAlertas(filtros),
    facetasAlertas(filtros),
  ]);

  return (
    <>
      <PageHeader
        modulo="Medição"
        titulo="Alertas"
        descricao="O que pede atenção nos contratos: acumulado acima do previsto, prazo, valor, diferença de planilha e reajuste"
      />
      <AlertasFiltros
        contratos={contratos.map((c) => ({ id: c.id, codigo: c.codigo, nomeObra: c.nomeObra }))}
        contratoId={contratoId}
        gravidade={gravidade}
        facetas={facetas}
      />
      <AlertasTabela alertas={alertas} />
    </>
  );
}
