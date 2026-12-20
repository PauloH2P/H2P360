import { redirect } from "next/navigation";

/** PRODUÇÃO > Requisições: a lista de documentos, só com requisições de material. */
export default function RequisicoesPage() {
  redirect("/documentos-emitidos?natureza=requisicao");
}
