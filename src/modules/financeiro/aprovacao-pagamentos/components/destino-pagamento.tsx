import {
  textoDestino,
  type DestinoPagamento,
} from "@/modules/_shared/destino-pagamento";

/**
 * Para onde vai o dinheiro (chave Pix e/ou conta de quem recebe), na fila e na
 * tela inteira de um pagamento. O mesmo texto da mensagem do WhatsApp.
 *
 * Sem destino, diz isso em cor de atenção: quem aprova precisa ver que vai
 * liberar sem conferir a chave. Boleto é a exceção, porque ali o destino é o
 * próprio boleto e a falta de Pix não é problema.
 */
export function DestinoPagamentoTexto({
  destino,
  formaPagamentoNome,
}: {
  destino: DestinoPagamento | null;
  formaPagamentoNome: string | null;
}) {
  const texto = textoDestino(destino);
  if (texto) {
    return (
      <span className="break-words whitespace-pre-line">
        {texto}
        {destino?.origem === "observacao" ? (
          <span className="ml-1 font-normal text-muted-foreground">
            (da observação)
          </span>
        ) : null}
      </span>
    );
  }
  if (/boleto/i.test(formaPagamentoNome ?? "")) {
    return <span className="text-muted-foreground">Boleto</span>;
  }
  return (
    <span className="text-status-pendente">
      Pix/conta não informados no cadastro
    </span>
  );
}
