import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { empresasDeTrabalhadores } from "@/lib/dados/empresas";
import { formacoesDoAno, obterFormacao, pessoasQas } from "@/lib/dados/qas";
import { anoValido } from "@/lib/ferias";
import { horasPt } from "@/lib/obras";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Campo, Escolha, Pilula, hojePt, lerId } from "@/components/Campos";
import { EscolherTrabalhadores } from "@/components/EscolherTrabalhadores";
import { FormAcao } from "@/components/FormAcao";
import { apagarFormacao, guardarFormacao } from "../qas-acoes";

/** QAS > Formações: registo de formações com vários trabalhadores e as horas de cada um no ano. */
export default async function FormacoesPage({ searchParams }: PageProps<"/formacoes">) {
  const s = await exigir("formacoes", "ver");
  const sp = await searchParams;
  const ano = anoValido(sp.ano, Number(hojePt().slice(0, 4)));
  const criar = podeTodos(s, "formacoes", "criar"), editar = podeTodos(s, "formacoes", "editar");
  const idEditar = editar ? lerId(sp.editar) : undefined;
  const [empresas, todas, atual] = await Promise.all([empresasDeTrabalhadores(), formacoesDoAno(ano), idEditar ? obterFormacao(idEditar) : null]);
  const empresa = empresas.find((e) => e.id === sp.empresa);
  const pessoas = await pessoasQas([...todas.flatMap((f) => f.trabalhadores), ...(atual?.trabalhadores ?? [])].map((t) => t.id));
  // Com uma empresa escolhida, contam só os trabalhadores dela.
  const lista = todas.map((f) => ({ ...f, trabalhadores: f.trabalhadores.filter((t) => !empresa || t.empresa_id === empresa.id) })).filter((f) => f.trabalhadores.length);
  const porPessoa = pessoas.filter((p) => !empresa || p.empresa_id === empresa.id).map((p) => {
    const suas = lista.filter((f) => f.trabalhadores.some((t) => t.id === p.id));
    return { ...p, n: suas.length, horas: suas.reduce((t, f) => t + f.horas, 0), certificadas: suas.filter((f) => f.certificado).reduce((t, f) => t + f.horas, 0) };
  });
  const url = (o: { ano?: number; editar?: string }) => `/formacoes?${new URLSearchParams({ ano: String(o.ano ?? ano), ...(empresa ? { empresa: empresa.id } : {}), ...(o.editar ? { editar: o.editar } : {}) })}`;
  const escolha = pessoas.filter((p) => p.ativo || atual?.trabalhadores.some((t) => t.id === p.id));

  return (
    <div className="space-y-4">
      <Cabecalho titulo="Formações">
        <div className="flex items-center gap-2">
          <Link href={url({ ano: ano - 1 })} className="btn-sec" aria-label="Ano anterior">‹</Link>
          <span className="min-w-14 text-center font-semibold tabular-nums">{ano}</span>
          <Link href={url({ ano: ano + 1 })} className="btn-sec" aria-label="Ano seguinte">›</Link>
        </div>
      </Cabecalho>

      {(atual || criar) && (
        <details className="cartao" open={!!atual} key={atual?.id ?? "nova"}>
          <summary className="cursor-pointer font-semibold">{atual ? `Editar ${atual.nome}` : "Inserir formação"}</summary>
          <div className="mt-3 space-y-3">
            <FormAcao acao={guardarFormacao} botao={atual ? "Guardar" : "Inserir formação"} limpar={!atual}>
              {atual && <input type="hidden" name="id" value={atual.id} />}
              <Campo nome="nome" rotulo="Formação *" valor={atual?.nome} largo required maxLength={200} placeholder="Ex.: Trabalhos em altura" />
              <Campo nome="formador" rotulo="Quem deu *" valor={atual?.formador} required maxLength={200} placeholder="Entidade ou formador" />
              <Campo nome="data_inicio" rotulo="Data de início *" valor={atual?.data_inicio} type="date" required />
              <Campo nome="data_fim" rotulo="Data de fim *" valor={atual?.data_fim} type="date" required />
              <Campo nome="horas" rotulo="N.º de horas *" valor={atual?.horas} inputMode="decimal" required placeholder="Por trabalhador" />
              <Escolha nome="certificado" rotulo="Certificado *" valor={atual ? (atual.certificado ? "sim" : "nao") : ""} vazio="Escolha…" required opcoes={[{ v: "sim", r: "Com certificado" }, { v: "nao", r: "Sem certificado" }]} />
              <Campo nome="notas" rotulo="Notas" valor={atual?.notas} largo maxLength={1000} />
              <EscolherTrabalhadores pessoas={escolha} inicial={atual?.trabalhadores.map((t) => t.id)} />
            </FormAcao>
            {atual && <Link href={url({})} className="text-sm text-brand-ink hover:underline">Fechar</Link>}
          </div>
        </details>
      )}

      <form className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="ano" value={ano} />
        <div className="w-full sm:w-72"><Escolha nome="empresa" rotulo="Empresa" valor={empresa?.id} vazio="Todas" opcoes={empresas.map((e) => ({ v: e.id, r: e.e_propria ? "H2P" : e.nome }))} /></div>
        <button className="btn-sec">Ver</button>
      </form>

      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Formação</th><th>Datas</th><th className="text-right">Horas</th><th>Quem deu</th><th>Certificado</th><th>Trabalhadores</th>{editar && <th />}</tr></thead>
          <tbody>
            {lista.map((f) => (
              <tr key={f.id}>
                <td className="font-medium">{f.nome}{f.notas && <div className="text-xs font-normal text-muted">{f.notas}</div>}</td>
                <td className="whitespace-nowrap text-xs tabular-nums">{dataPt(f.data_inicio)}{f.data_fim !== f.data_inicio && ` a ${dataPt(f.data_fim)}`}</td>
                <td className="text-right tabular-nums">{horasPt(f.horas)}</td>
                <td className="text-xs">{f.formador}</td>
                <td><Pilula cor={f.certificado ? "ok" : "neutro"}>{f.certificado ? "Com certificado" : "Sem certificado"}</Pilula></td>
                <td className="text-xs"><details><summary className="cursor-pointer whitespace-nowrap">{f.trabalhadores.length} {f.trabalhadores.length === 1 ? "trabalhador" : "trabalhadores"}</summary>{f.trabalhadores.map((t) => t.nome).join(", ")}</details></td>
                {editar && (
                  <td>
                    <div className="flex items-center gap-3">
                      <Link href={url({ editar: f.id })} className="text-xs text-brand-ink hover:underline">Editar</Link>
                      <FormAcao acao={apagarFormacao} botao="Apagar" sec confirmar="Apagar esta formação?" className="flex"><input type="hidden" name="id" value={f.id} /></FormAcao>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={7} className="text-sm text-muted">Nenhuma formação em {ano}{empresa && ` para ${empresa.e_propria ? "a H2P" : empresa.nome}`}.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="cartao space-y-3">
        <h2 className="font-semibold">Horas por trabalhador em {ano}</h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Trabalhador</th><th>Empresa</th><th className="text-right">Formações</th><th className="text-right">Horas</th><th className="text-right">Com certificado</th></tr></thead>
            <tbody>
              {porPessoa.map((p) => (
                <tr key={p.id} className={p.n ? "" : "text-muted"}>
                  <td>{p.nome}</td><td className="text-xs">{p.empresa}</td><td className="text-right tabular-nums">{p.n}</td>
                  <td className="text-right font-medium tabular-nums">{horasPt(p.horas)}</td><td className="text-right tabular-nums">{horasPt(p.certificadas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">As horas contam no ano em que a formação termina.</p>
      </div>
    </div>
  );
}
