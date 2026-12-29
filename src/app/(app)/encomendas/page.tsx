import { redirect } from "next/navigation";

/** As encomendas passaram a ser documentos (migração 0018): links antigos vão para a lista de documentos. */
export default async function EncomendasAntigas({ searchParams }: PageProps<"/encomendas">) {
  const sp = await searchParams;
  const obra = typeof sp.obra === "string" && /^[0-9a-f-]{36}$/.test(sp.obra) ? `&obra=${sp.obra}` : "";
  redirect(`/documentos-emitidos?natureza=encomenda${obra}`);
}
