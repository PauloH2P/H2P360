import Link from "next/link";
import { ESTADOS_OBRA, euro } from "@/lib/obras";
import type { ObraAfeta } from "@/lib/dados/obras";
import { BotaoRetirarSub, BotaoRetirarTrabalhador, FormEmpresaObra, FormObraTrabalhador } from "@/components/FormsObras";

type Opcao = { id: string; nome: string };

/** Obras de uma empresa e quem dela está em cada uma. Primeiro atribui-se a empresa à obra, depois cada trabalhador; os da H2P entram diretamente. */
export function AfetacaoObras({ empresa, obras, abertas, equipa, verCustos, verFichas }: {
  empresa: { id: string; propria: boolean }; obras: (ObraAfeta & { editar: boolean })[]; abertas: Opcao[]; equipa: Opcao[]; verCustos: boolean; verFichas: boolean;
}) {
  const terminada = (o: ObraAfeta) => o.estado === "concluida" || o.estado === "fechada";
  const porAtribuir = abertas.filter((a) => !obras.some((o) => o.id === a.id));
  const cartao = (o: (typeof obras)[number]) => {
    const fora = equipa.filter((p) => !o.trabalhadores.some((t) => t.id === p.id));
    return (
      <li key={o.id} className="space-y-3 rounded-md border border-line p-3" data-obra={o.codigo}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Link href={`/obras/${o.id}`} className="font-medium hover:underline"><span className="font-mono text-brand-ink">{o.codigo}</span> · {o.nome}</Link>
            <p className="text-xs text-muted">
              {[ESTADOS_OBRA[o.estado], o.trabalhos, verCustos && o.valor_contratado != null && `contratado ${euro(o.valor_contratado)}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          {o.editar && !empresa.propria && <BotaoRetirarSub obraId={o.id} empresaId={empresa.id} />}
        </div>
        {o.trabalhadores.length === 0 ? <p className="text-sm text-muted">Ainda sem trabalhadores nesta obra.</p> : (
          <ul className="divide-y divide-line text-sm">
            {o.trabalhadores.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-1.5">
                <span>{verFichas ? <Link href={`/colaboradores/${t.id}`} className="hover:underline">{t.nome}</Link> : t.nome}{t.funcao && <span className="text-xs text-muted"> · {t.funcao}</span>}</span>
                {o.editar && <BotaoRetirarTrabalhador obraId={o.id} colaboradorId={t.id} />}
              </li>
            ))}
          </ul>
        )}
        {o.editar && !terminada(o) && (fora.length > 0
          ? <FormObraTrabalhador obraId={o.id} pessoas={fora} />
          : <p className="text-xs text-muted">{equipa.length ? "Todos os trabalhadores da empresa já estão nesta obra." : "A empresa ainda não tem trabalhadores registados."}</p>)}
      </li>
    );
  };
  const ativas = obras.filter((o) => !terminada(o)), antigas = obras.filter(terminada);
  return (
    <section id="obras" className="cartao scroll-mt-4 space-y-4">
      <h2 className="font-semibold">Obras e trabalhadores em cada obra</h2>
      {abertas.length > 0 && (empresa.propria
        ? <FormObraTrabalhador obras={abertas} pessoas={equipa} />
        : porAtribuir.length > 0 && <FormEmpresaObra empresaId={empresa.id} obras={porAtribuir} verValor={verCustos} />)}
      {ativas.length > 0 ? <ul className="grid gap-3 xl:grid-cols-2">{ativas.map(cartao)}</ul> : <p className="text-sm text-muted">Não está em nenhuma obra aberta.</p>}
      {antigas.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-brand-ink">Obras concluídas ({antigas.length})</summary>
          <ul className="mt-3 grid gap-3 xl:grid-cols-2">{antigas.map(cartao)}</ul>
        </details>
      )}
    </section>
  );
}
