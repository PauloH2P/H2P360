export const ESTADOS: Record<string, string> = {
  ativa: "Ativa",
  avariada: "Avariada",
  em_reparacao: "Em reparação",
  abatida: "Abatida",
  perdida: "Perdida",
};

export const MOVIMENTOS: Record<string, string> = {
  registo: "Registo",
  atribuicao: "Atribuição",
  transferencia: "Transferência",
  devolucao: "Devolução ao armazém",
  estado: "Mudança de estado",
};

export function dataPt(v: string | null | undefined, comHora = false) {
  if (!v) return "—";
  const d = new Date(v);
  return comHora
    ? d.toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" })
    : d.toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" });
}
