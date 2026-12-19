import { notFound } from "next/navigation";

import { PageHeader } from "@/components/canonicos";
import { getUsuarioLogado, temPermissao } from "@/lib/permissoes";
import { ContratosTabela } from "@/modules/medicao/contratos/components/contratos-tabela";
import { NovoContratoBotao } from "@/modules/medicao/contratos/components/novo-contrato-botao";
import { facetasContratos, listarContratos } from "@/modules/medicao/contratos/queries";
import { STATUS_CONTRATO, TIPOS_CONTRATANTE } from "@/modules/medicao/_shared/rotulos";
import { selecaoMulti } from "@/modules/_shared/filtros-facetados";
import { lerCatalogoDaUrl } from "@/modules/financeiro/_shared/listas-na-url";

const RECURSO = "medicao.contratos" as const;

function primeiro(valor: string | string[] | undefined): string {
  return (Array.isArray(valor) ? valor[0] : valor)?.trim() ?? "";
}

export default async function PaginaContratos({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const usuario = await getUsuarioLogado();
  if (!usuario || !temPermissao(usuario, RECURSO, "ver")) notFound();

  const podeCriar = temPermissao(usuario, RECURSO, "criar");
  const podeExcluir = temPermissao(usuario, RECURSO, "excluir");
  // Mesmas duas permissões que `restaurarContrato` confere de novo no servidor.
  const podeRestaurar = podeExcluir && temPermissao(usuario, "administracao.lixeira", "editar");

  const params = await searchParams;
  // Marcação múltipla: `?status=a,b&tipo=x,y`, só o que é do catálogo.
  const status = lerCatalogoDaUrl(params.status, STATUS_CONTRATO).join(",");
  const tipo = lerCatalogoDaUrl(params.tipo, TIPOS_CONTRATANTE).join(",");
  const lixeira = podeExcluir && primeiro(params.lixeira) === "1";

  const [contratos, facetas] = await Promise.all([
    listarContratos({
      status: status || undefined,
      tipo: tipo || undefined,
      lixeira,
    }),
    facetasContratos({ status: selecaoMulti(status), tipos: selecaoMulti(tipo), lixeira }),
  ]);

  return (
    <>
      <PageHeader
        modulo="Medição"
        titulo="Contratos"
        descricao="Contratos medidos pelo módulo. Você só vê os contratos em que está na lista de acesso"
        acoes={podeCriar ? <NovoContratoBotao /> : undefined}
      />
      <ContratosTabela
        contratos={contratos}
        status={status}
        tipo={tipo}
        lixeira={lixeira}
        podeCriar={podeCriar}
        podeExcluir={podeExcluir}
        podeRestaurar={podeRestaurar}
        facetas={facetas}
      />
    </>
  );
}
