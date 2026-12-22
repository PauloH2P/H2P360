import type { Bobine } from "@/lib/dados/bobines";
import { TIPOS_DOC_BOBINE } from "@/lib/fluxo";
import { Campo, Escolha, opcoesDe, opcoesNome } from "./Campos";

export function CamposBobine({ b, hoje, fornecedores }: { b?: Bobine; hoje?: string; fornecedores: { id: string; nome: string }[] }) {
  return (
    <>
      <Campo nome="matricula" rotulo="Matrícula *" valor={b?.matricula} required maxLength={50} />
      <Campo nome="descricao" rotulo="Descrição (cabo, tamanho)" valor={b?.descricao} maxLength={200} />
      <Escolha nome="fornecedor_id" rotulo="Fornecedor (dono) *" valor={b?.fornecedor_id} vazio="Escolher…" opcoes={opcoesNome(fornecedores)} required />
      <Campo nome="data_entrada" rotulo="Data de entrada *" type="date" valor={b?.data_entrada ?? hoje} required />
      <Escolha nome="doc_tipo" rotulo="Documento de entrada" valor={b?.doc_tipo} vazio="—" opcoes={opcoesDe(TIPOS_DOC_BOBINE)} />
      <Campo nome="doc_numero" rotulo="N.º guia ou fatura" valor={b?.doc_numero} maxLength={50} />
      <Campo nome="notas" rotulo="Notas" valor={b?.notas} maxLength={2000} largo />
    </>
  );
}
