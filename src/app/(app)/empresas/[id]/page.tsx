import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { obrasDaEmpresa, obterEmpresa, podeNaEmpresa, podeVerEmpresa, trabalhadoresDaEmpresa } from "@/lib/dados/empresas";
import { documentosDe, obrigatoriosEmFalta, tiposDocumento } from "@/lib/dados/documentos";
import { ESTADOS_OBRA, euro } from "@/lib/obras";
import { pode, podeTodos } from "@/lib/permissoes";
import { obrasAfetas, obrasParaAfetar, podeNaObra } from "@/lib/dados/obras";
import { AfetacaoObras } from "@/components/AfetacaoObras";
import { FormEmpresa, FormTrabalhador, type Dono } from "@/components/FormsObras";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { JuntarDocumentos } from "@/components/JuntarDocumentos";
import { TabelaDocumentos } from "@/components/Documentos";

export default async function EmpresaPage({ params }: PageProps<"/empresas/[id]">) {
  const { id } = await params;
  const s = await getSessao();
  const e = await obterEmpresa(id);
  if (!e || !podeVerEmpresa(s, e)) notFound();
  // Os trabalhadores da H2P só aparecem a quem pode ver utilizadores.
  const comTrabalhadores = e.e_subempreiteiro || (!!e.e_propria && podeTodos(s, "trabalhadores", "ver"));
  const editar = podeNaEmpresa(s, e, "editar");
  const juntar = e.e_propria ? podeTodos(s, "trabalhadores", "gerir") : podeTodos(s, "empresas", "editar");
  const docsQas = podeTodos(s, "qas", "criar");
  const verCustos = podeTodos(s, "custos", "ver");
  // A atribuição às obras faz-se só aqui. Quem a faz vê os nomes dos trabalhadores, mesmo sem acesso às fichas da H2P.
  const naObra = e.e_subempreiteiro || !!e.e_propria;
  const afetar = naObra && pode(s, "obras", "editar");
  const [afetas, abertas, equipa] = await Promise.all([
    naObra && (afetar || comTrabalhadores) ? obrasAfetas(id) : [], afetar ? obrasParaAfetar() : [], afetar ? trabalhadoresDaEmpresa(id) : [],
  ]);
  const [obras, trabalhadores, docs, tipos, emFalta] = await Promise.all([
    obrasDaEmpresa(id), comTrabalhadores ? trabalhadoresDaEmpresa(id) : [], documentosDe("subempreiteiro", id), tiposDocumento(),
    e.e_subempreiteiro ? obrigatoriosEmFalta("subempreiteiro", id) : [],
  ]);
  const donos: Dono[] = [
    { entidade: "subempreiteiro", id: e.id, nome: `${e.nome} (empresa)` },
    ...trabalhadores.filter((t) => t.ativo).map((t) => ({ entidade: "trabalhador" as const, id: t.id, nome: t.nome })),
  ];
  const voltar = e.e_subempreiteiro || e.e_propria ? ["/empresas", "Empresas"] : ["/clientes", "Clientes e donos de obra"];

  const [leituraAtiva, guardaFicheiros] = await Promise.all([leituraConfigurada(), sharepointConfigurado()]);

  return (
    <div className="space-y-4">
      <Link href={voltar[0]} className="text-sm text-brand-ink hover:underline">← {voltar[1]}</Link>
      <div>
        <h1 className="text-2xl font-bold">{e.nome}</h1>
        <p className="text-muted">
          {[e.e_cliente && "Cliente", e.e_dono_obra && "Dono de obra", e.e_subempreiteiro && "Subempreiteiro"].filter(Boolean).join(" · ")}
          {" · NIF "}{e.nif ?? "—"}{!e.ativa && " · inativa"}
          {guardaFicheiros && e.e_subempreiteiro && <> · <a href={`/pasta/empresas/${id}`} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">Pasta no SharePoint</a></>}
        </p>
        <p className="text-sm text-muted">
          {[e.morada, e.codigo_postal, e.localidade].filter(Boolean).join(", ") || "sem morada"} · {e.email ?? "sem email"} · {e.telefone ?? "sem telefone"}
          {e.contacto && <> · {e.contacto}</>}
        </p>
      </div>

      {naObra && (afetar || comTrabalhadores) && (
        <AfetacaoObras empresa={{ id: e.id, propria: !!e.e_propria }} obras={afetas.map((o) => ({ ...o, editar: afetar && podeNaObra(s, o, "editar") }))}
          abertas={abertas.filter((o) => podeNaObra(s, o, "editar")).map((o) => ({ id: o.id, nome: `${o.codigo} · ${o.nome}` }))}
          equipa={equipa.filter((t) => t.ativo).map((t) => ({ id: t.id, nome: t.nome }))} verCustos={verCustos} verFichas={comTrabalhadores} />
      )}

      {(!naObra || obras.length > 0) && <div className="cartao space-y-3">
        <h2 className="font-semibold">{naObra ? "Obras em que é cliente ou dono de obra" : "Obras"}</h2>
        {obras.length === 0 ? <p className="text-sm text-muted">Sem obras associadas.</p> : (
          <div className="overflow-x-auto"><table className="tabela">
            <thead><tr><th>Código</th><th>Obra</th><th>Papel</th><th>Estado</th></tr></thead>
            <tbody>
              {obras.map((o) => (
                <tr key={o.id}>
                  <td><Link href={`/obras/${o.id}`} className="font-mono text-brand-ink hover:underline">{o.codigo}</Link></td>
                  <td>{o.nome}</td><td className="text-xs">{o.papel}</td><td className="text-xs">{ESTADOS_OBRA[o.estado]}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>}

      {comTrabalhadores && (
        <div className="cartao space-y-3">
          <h2 className="font-semibold">Trabalhadores</h2>
          {trabalhadores.length === 0 ? <p className="text-sm text-muted">Sem trabalhadores registados.</p> : (
            <div className="overflow-x-auto"><table className="tabela">
              <thead><tr><th>Nome</th><th>NIF</th><th>Categoria</th>{verCustos && <th className="text-right">Valor/hora</th>}<th>Acesso</th><th>Ativo</th></tr></thead>
              <tbody>
                {trabalhadores.map((t) => (
                  <tr key={t.id} className={t.ativo ? "" : "opacity-60"}>
                    <td><Link href={`/colaboradores/${t.id}`} className="text-brand-ink hover:underline">{t.nome}</Link></td><td className="font-mono text-xs">{t.nif ?? "—"}</td><td className="text-xs">{t.categoria ?? "—"}</td>
                    {verCustos && <td className="text-right tabular-nums">{t.custo_hora != null ? euro(t.custo_hora) : <span className="text-muted">{euro(e.custo_hora)} (empresa)</span>}</td>}
                    <td className="text-xs">{t.tem_conta ? "✓ com conta" : "—"}</td>
                    <td className="text-xs">{t.ativo ? "Sim" : "Não"}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          {juntar && <FormTrabalhador empresaId={e.id} />}
        </div>
      )}

      <div className="cartao space-y-3">
        <h2 className="font-semibold">Documentos {e.e_subempreiteiro && "da empresa e dos trabalhadores"}</h2>
        {emFalta.length > 0 && (
          <p className="rounded-md bg-warning-tint px-3 py-2 text-sm text-warning">
            Documentos obrigatórios da empresa em falta ou expirados: {emFalta.map((t) => t.nome).join(", ")}
          </p>
        )}
        <TabelaDocumentos docs={docs} comDono apagar={docsQas} />
        {docsQas && <JuntarDocumentos tipos={tipos} donos={donos} leituraAtiva={leituraAtiva} guardaFicheiros={guardaFicheiros} />}
      </div>

      {editar && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Editar dados da empresa</summary>
          <div className="mt-3"><FormEmpresa e={e} /></div>
        </details>
      )}
    </div>
  );
}
