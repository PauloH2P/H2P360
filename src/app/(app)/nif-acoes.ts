"use server";

import { getSessao } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { procurarNifBD } from "@/lib/dados/nif";
import { nifValido } from "@/lib/validacao";
import type { DadosNif } from "@/lib/nif";

export type RespostaNif = { dados?: DadosNif; erro?: string };

/** Procura um NIF no NIF.PT (com cache). Só para quem pode criar ou editar empresas ou fornecedores. */
export async function procurarNif(nifBruto: string): Promise<RespostaNif> {
  const s = await getSessao();
  const permitido = (["criar", "editar"] as const).some((a) => (["clientes", "empresas", "fornecedores"] as const).some((m) => pode(s, m, a)));
  if (!permitido) return { erro: "Sem permissão para pesquisar NIF." };

  const nif = String(nifBruto ?? "").replace(/\s/g, "").replace(/^PT/i, "");
  if (!nifValido(nif)) return { erro: "NIF inválido (confirme os 9 dígitos)." };

  if (!(await dentroDoLimite(`nif:${s.colaborador.id}`, 20, 60))) {
    await registarEvento("limite_excedido", "aviso", { colaboradorId: s.colaborador.id, detalhe: { acao: "nif" } });
    return { erro: "Demasiadas pesquisas seguidas. Aguarde um minuto." };
  }
  try {
    const dados = await procurarNifBD(nif);
    return dados ? { dados } : { erro: "O NIF.PT não tem dados para este NIF." };
  } catch (e) {
    return { erro: mensagemErro(e, "Não foi possível pesquisar o NIF.") };
  }
}
