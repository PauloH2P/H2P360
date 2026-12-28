import type { Resultado } from "@/app/(app)/acoes";
import { dataPt } from "@/lib/tipos";
import { FormAcao } from "./FormAcao";

/** Estado do Excel que a app mantém na pasta da obra: ligação, última atualização e o motivo da última falha. */
export function ExcelSharepoint({ id, registo: r, acao }: {
  id: string; registo: { excel_link: string | null; excel_em: string | null; excel_erro: string | null }; acao?: (s: Resultado, fd: FormData) => Promise<Resultado>;
}) {
  const alterado = !!r.excel_erro?.includes("alterado à mão");
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-sm ${r.excel_erro ? "rounded-md border border-warning bg-warning-tint p-3" : ""}`}>
      {r.excel_erro
        ? <p><span className="font-semibold">Excel no SharePoint por atualizar.</span> {r.excel_erro}{r.excel_link && <> <a href={r.excel_link} target="_blank" rel="noreferrer" className="text-brand-ink underline">Abrir o Excel</a></>}</p>
        : r.excel_link
          ? <p><a href={r.excel_link} target="_blank" rel="noreferrer" className="text-brand-ink underline">Excel no SharePoint</a> <span className="text-muted">· atualizado {dataPt(r.excel_em, true)}</span></p>
          : <p className="text-muted">Ainda não tem Excel na pasta da obra.</p>}
      {acao && (
        <FormAcao acao={acao} sec className="flex flex-wrap items-center gap-2" botao={alterado ? "Substituir pelo da app" : r.excel_link ? "Atualizar Excel" : "Criar Excel no SharePoint"}
          confirmar={alterado ? "As alterações feitas à mão saem do ficheiro (ficam no histórico de versões do SharePoint)." : undefined}>
          <input type="hidden" name="id" value={id} />
        </FormAcao>
      )}
    </div>
  );
}
