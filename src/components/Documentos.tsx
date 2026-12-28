import { NOMES_ESTADO_DOC, estadoDocumento, type EstadoDoc } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Pilula } from "@/components/Campos";
import { BotaoApagarDocumento, CaixaDocumentoAtivo } from "@/components/FormsObras";

const COR: Record<EstadoDoc, string> = {
  expirado: "bg-negative-tint text-negative",
  a_expirar: "bg-warning-tint text-warning",
  ok: "bg-positive-tint text-positive",
  sem_validade: "bg-surface-100 text-muted",
};

export function EstadoDocumento({ validade, dias }: { validade: string | null; dias?: number }) {
  const e = estadoDocumento(validade, undefined, dias);
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COR[e]}`}>{NOMES_ESTADO_DOC[e]}</span>;
}

type Doc = {
  id: string; tipo: string; descricao: string | null; link: string | null; nome_ficheiro: string | null;
  data_validade: string | null; entidade_nome: string; dias_aviso?: number; origem?: string; ativo: boolean;
};

/** Tabela de documentos de uma obra, empresa ou pessoa. */
export function TabelaDocumentos({ docs, comDono = false, apagar = false }: { docs: Doc[]; comDono?: boolean; apagar?: boolean }) {
  if (!docs.length) return <p className="text-sm text-muted">Ainda sem documentos registados.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="tabela">
        <thead><tr>{comDono && <th>De quem</th>}<th>Documento</th><th>Válido até</th><th>Estado</th><th>Ficheiro</th>{apagar && <><th>Ativo</th><th /></>}</tr></thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id} className={d.ativo ? "" : "text-muted"}>
              {comDono && <td className="text-xs">{d.entidade_nome}</td>}
              <td>{d.tipo}{d.descricao && <div className="text-xs text-muted">{d.descricao}</div>}</td>
              <td className="whitespace-nowrap text-xs tabular-nums">{dataPt(d.data_validade)}</td>
              <td>{d.ativo ? <EstadoDocumento validade={d.data_validade} dias={d.dias_aviso} /> : <Pilula cor="neutro">Inativo</Pilula>}</td>
              <td className="text-xs">
                {d.link ? <a href={d.link} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">{d.nome_ficheiro ?? "Abrir"}</a>
                  : (d.nome_ficheiro ?? "—")}
              </td>
              {apagar && (d.origem === "ficha"
                ? <td colSpan={2} className="text-xs text-muted">da ficha</td>
                : <><td><CaixaDocumentoAtivo id={d.id} ativo={d.ativo} nome={`${d.tipo} de ${d.entidade_nome}`} /></td><td><BotaoApagarDocumento id={d.id} /></td></>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
