"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { toast } from "@/components/canonicos/toast";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DADOS_PAGAMENTO } from "@/modules/_shared/destino-pagamento";
import { definirDadosPagamento } from "@/modules/financeiro/lancamentos/actions";

export interface DadosPagamentoEditorProps {
  lancamentoId: string;
  valorAtual: string | null;
  podeEditar: boolean;
  /**
   * Parcela aprovada aguardando pagamento: o destino fica travado, porque quem
   * aprovou viu outro. O banco recusa do mesmo jeito; aqui é para explicar.
   */
  temParcelaAprovada: boolean;
}

/**
 * "Dados para pagamento" do lançamento: chave Pix, conta ou linha digitável,
 * qualquer forma. É o que aparece como "Pagar em" na aprovação e na mensagem do
 * WhatsApp, acima do cadastro do fornecedor.
 *
 * Fica fora do formulário do lançamento de propósito: lançamento de OC não abre
 * o formulário, e é a maior parte da fila.
 */
export function DadosPagamentoEditor({
  lancamentoId,
  valorAtual,
  podeEditar,
  temParcelaAprovada,
}: DadosPagamentoEditorProps) {
  const router = useRouter();
  const [texto, setTexto] = React.useState(valorAtual ?? "");
  const [salvando, setSalvando] = React.useState(false);

  const mudou = texto.trim() !== (valorAtual ?? "").trim();
  const travado = !podeEditar || temParcelaAprovada;

  async function salvar() {
    setSalvando(true);
    try {
      const resultado = await definirDadosPagamento(lancamentoId, texto);
      if ("erro" in resultado) {
        toast.error(resultado.erro);
        return;
      }
      toast.success(
        texto.trim() === ""
          ? "Dados para pagamento apagados"
          : "Dados para pagamento salvos",
      );
      router.refresh();
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        id="lancamento-dados-pagamento"
        aria-label="Dados para pagamento"
        value={texto}
        onChange={(evento) => setTexto(evento.target.value)}
        maxLength={MAX_DADOS_PAGAMENTO}
        rows={3}
        placeholder="Chave Pix, banco/agência/conta ou linha digitável do boleto"
        disabled={travado || salvando}
        className="max-w-md"
      />
      <p className="text-legenda text-muted-foreground">
        Aparece como &ldquo;Pagar em&rdquo; para quem aprova. Vazio, vale o Pix ou
        a conta do cadastro do fornecedor.
      </p>
      {podeEditar && temParcelaAprovada ? (
        <p className="text-legenda text-status-pendente">
          Há parcela aprovada aguardando pagamento. Para trocar o destino, envie
          para revisão antes.
        </p>
      ) : null}
      {travado ? null : (
        <div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!mudou || salvando}
            onClick={() => void salvar()}
          >
            {salvando ? <LoaderCircle className="animate-spin" /> : null}
            Salvar dados para pagamento
          </Button>
        </div>
      )}
    </div>
  );
}
