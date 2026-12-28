import type { ReactNode } from "react";
import type { Orcamento } from "@/lib/dados/comercial";
import { Campo, Escolha, opcoesNome } from "./Campos";

export const CORES_ORCAMENTO: Record<string, "ok" | "aviso" | "mau" | "neutro"> = { adjudicado: "ok", negociacao: "aviso", perdido: "mau" };

/** Campos do pedido de orçamento (novo e edição). */
export function CamposOrcamento({ o, numero, hoje, eu, clientes, pessoas, cliente }: {
  o?: Partial<Orcamento>; numero?: string; hoje?: string; eu?: string; clientes: { id: string; nome: string }[]; pessoas: { id: string; nome: string }[];
  /** Substitui a escolha do cliente. */ cliente?: ReactNode;
}) {
  return (
    <>
      <Campo nome="numero" rotulo="Número *" valor={o?.numero ?? numero} required maxLength={30} />
      <Campo nome="nome" rotulo="Nome da empreitada *" valor={o?.nome} required maxLength={200} largo />
      {cliente ?? <Escolha nome="cliente_id" rotulo="Quem pediu (cliente) *" valor={o?.cliente_id} vazio="Escolher…" opcoes={opcoesNome(clientes)} required />}
      <Campo nome="pedido_por" rotulo="Pessoa de contacto" valor={o?.pedido_por} maxLength={100} />
      <Campo nome="contacto_email" rotulo="Email do contacto" type="email" valor={o?.contacto_email} maxLength={254} />
      <Campo nome="contacto_telefone" rotulo="Telefone do contacto" valor={o?.contacto_telefone} maxLength={40} />
      <Campo nome="local_obra" rotulo="Local da obra" valor={o?.local_obra} maxLength={300} />
      <Campo nome="tipo_obra" rotulo="Tipo de obra" valor={o?.tipo_obra} maxLength={100} placeholder="Ex.: Habitação" />
      <Escolha nome="responsavel_id" rotulo="Responsável na H2P" valor={o?.responsavel_id !== undefined ? o.responsavel_id : eu} vazio="—" opcoes={opcoesNome(pessoas)} />
      <Campo nome="data_pedido" rotulo="Data do pedido *" type="date" valor={o?.data_pedido ?? hoje} required />
      <Campo nome="data_limite" rotulo="Data limite de entrega" type="date" valor={o?.data_limite} />
      <Campo nome="pasta_sharepoint" rotulo="Pasta no SharePoint" placeholder="Automática; preencha só se estiver noutro local" maxLength={2000} valor={o?.pasta_sharepoint} />
      <div className="col-span-full">
        <label className="rotulo" htmlFor="notas">Notas</label>
        <textarea id="notas" name="notas" defaultValue={o?.notas ?? ""} rows={o?.notas ? 5 : 2} maxLength={4000} className="campo" />
      </div>
    </>
  );
}
