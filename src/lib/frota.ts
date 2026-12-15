export const TIPOS_EVENTO: Record<string, string> = {
  km: "Registo de km",
  revisao: "Revisão",
  inspecao: "Inspeção (IPO)",
  reparacao: "Reparação",
  pneus: "Pneus",
  avaria: "Avaria / acidente",
  seguro: "Seguro",
  iuc: "IUC",
  nota: "Nota",
};

export const ESTADOS_VIATURA: Record<string, string> = {
  ativa: "Ativa",
  inativa: "Inativa",
  vendida: "Vendida",
  abatida: "Abatida",
};

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export type ViaturaAlerta = {
  km_atual: number | null;
  km_proxima_revisao: number | null;
  data_proxima_ipo: string | null;
  data_seguro: string | null;
  mes_iuc: number | null;
  estado: string;
};

export type Alerta = { tipo: "revisao" | "ipo" | "iuc" | "seguro"; nivel: "aviso" | "urgente"; texto: string };

const dias = (d: string) => Math.ceil((new Date(d + "T00:00:00").getTime() - Date.now()) / 86400000);

export function alertasViatura(v: ViaturaAlerta, hoje = new Date()): Alerta[] {
  if (v.estado !== "ativa") return [];
  const out: Alerta[] = [];
  if (v.km_atual != null && v.km_proxima_revisao != null) {
    const falta = v.km_proxima_revisao - v.km_atual;
    if (falta <= 0) out.push({ tipo: "revisao", nivel: "urgente", texto: `Revisão passada há ${(-falta).toLocaleString("pt-PT")} km` });
    else if (falta <= 2000) out.push({ tipo: "revisao", nivel: "aviso", texto: `Revisão daqui a ${falta.toLocaleString("pt-PT")} km` });
  }
  if (v.data_proxima_ipo) {
    const d = dias(v.data_proxima_ipo);
    if (d < 0) out.push({ tipo: "ipo", nivel: "urgente", texto: `IPO em atraso (${-d} dias)` });
    else if (d <= 30) out.push({ tipo: "ipo", nivel: d <= 7 ? "urgente" : "aviso", texto: d === 0 ? "IPO hoje" : `IPO daqui a ${d} dias` });
  }
  if (v.data_seguro) {
    const d = dias(v.data_seguro);
    if (d < 0) out.push({ tipo: "seguro", nivel: "urgente", texto: `Seguro expirado (${-d} dias)` });
    else if (d <= 30) out.push({ tipo: "seguro", nivel: "aviso", texto: `Seguro renova daqui a ${d} dias` });
  }
  if (v.mes_iuc) {
    const m = hoje.getMonth() + 1;
    if (v.mes_iuc === m) out.push({ tipo: "iuc", nivel: "aviso", texto: `IUC a pagar este mês (${MESES[m - 1]})` });
    else if (v.mes_iuc === (m % 12) + 1) out.push({ tipo: "iuc", nivel: "aviso", texto: `IUC no próximo mês (${MESES[v.mes_iuc - 1]})` });
  }
  return out;
}

export function Km(n: number | null | undefined) {
  return n == null ? "—" : n.toLocaleString("pt-PT") + " km";
}
