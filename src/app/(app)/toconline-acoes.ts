"use server";

import { exigir } from "@/lib/auth";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { seriesTOConline } from "@/lib/dados/toconline";
import type { Resultado } from "./acoes";

/** BACKOFFICE > Configurações: confirma as credenciais guardadas. Só lê as séries, não emite nem comunica documentos. */
export async function testarTOConline(): Promise<Resultado> {
  const s = await exigir("configuracoes", "gerir");
  if (!(await dentroDoLimite(`toconline:${s.colaborador.id}`, 10, 60))) return { erro: "Demasiados testes seguidos. Aguarde um minuto." };
  try {
    const guias = (await seriesTOConline()).filter((x) => x.tipo === "GT");
    return { ok: guias.length ? `Ligação a funcionar. Séries de guias de transporte (GT): ${guias.map((g) => g.nome || "sem nome").join(", ")}.`
      : "Ligação a funcionar, mas não encontrei nenhuma série de guias de transporte (GT) ativa no TOConline." };
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
}
