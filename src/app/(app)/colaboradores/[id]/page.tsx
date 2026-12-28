import Link from "next/link";
import { notFound } from "next/navigation";
import { exigir, getSessao } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { empresasDeTrabalhadores } from "@/lib/dados/empresas";
import { obrasDoTrabalhador } from "@/lib/dados/obras";
import { documentosDe, obrigatoriosEmFalta, tiposDocumento } from "@/lib/dados/documentos";
import { ESTADOS_OBRA } from "@/lib/obras";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { JuntarDocumentos } from "@/components/JuntarDocumentos";
import { TabelaDocumentos } from "@/components/Documentos";
import { listaColaboradores, obterColaborador } from "@/lib/dados/colaboradores";
import { ferramentasDoColaborador } from "@/lib/dados/ferramentas";
import { viaturasDoColaborador } from "@/lib/dados/viaturas";
import { dataPt } from "@/lib/tipos";
import { FormColaborador } from "@/components/FormColaborador";
import { FormMovimento } from "@/components/FormMovimento";

/** Ficha do trabalhador. Quem tem a página Trabalhadores vê todos; quem vê empresas vê os dos subempreiteiros. */
export default async function ColaboradorPage({ params, searchParams }: PageProps<"/colaboradores/[id]">) {
  const { id } = await params;
  const { de } = await searchParams;
  const s0 = await getSessao();
  // Sem nenhuma das duas permissões: regista o acesso negado e volta ao início.
  const s = podeTodos(s0, "empresas", "ver") ? s0 : await exigir("trabalhadores", "ver");
  const c = await obterColaborador(id);
  const verTodos = podeTodos(s, "trabalhadores", "ver");
  if (!c || !(verTodos || (!c.empresa_propria && podeTodos(s, "empresas", "ver")))) notFound();
  // Perfil, email de login e IBAN: só com Utilizadores > gerir.
  const gerir = podeTodos(s, "utilizadores", "gerir");
  const editar = podeTodos(s, "trabalhadores", "gerir") || (!c.empresa_propria && podeTodos(s, "empresas", "editar"));
  const moverFerramentas = podeTodos(s, "equipamentos", "editar");
  const docsQas = podeTodos(s, "qas", "criar");
  const [ferramentas, colaboradores, viaturas, obras, docs, emFalta, tipos, empresas] = await Promise.all([
    ferramentasDoColaborador(id), listaColaboradores(), viaturasDoColaborador(id), obrasDoTrabalhador(id),
    documentosDe("trabalhador", id), obrigatoriosEmFalta("trabalhador", id), docsQas ? tiposDocumento() : [],
    editar ? empresasDeTrabalhadores() : [],
  ]);
  // Volta ao sítio de onde se veio: a lista de Trabalhadores ou a ficha da empresa.
  const voltar = !(de === "lista" && verTodos) && podeTodos(s, "empresas", "ver") ? [`/empresas/${c.empresa_id}`, c.empresa] : ["/colaboradores", "Trabalhadores"];

  const [leituraAtiva, guardaFicheiros] = await Promise.all([leituraConfigurada(), sharepointConfigurado()]);

  return (
    <div className="space-y-4">
      <Link href={voltar[0]} className="text-sm text-brand-ink hover:underline">← {voltar[1]}</Link>
      <div>
        <h1 className="text-2xl font-bold">{c.nome}</h1>
        <p className="text-muted">
          {c.empresa_propria ? "H2P" : <Link href={`/empresas/${c.empresa_id}`} className="hover:underline">{c.empresa}</Link>}
          {c.categoria && <> · {c.categoria}</>}{!c.ativo && " · inativo"}
          {guardaFicheiros && <> · <a href={`/pasta/trabalhadores/${id}`} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">Pasta no SharePoint</a></>}
        </p>
        <p className="text-sm text-muted">
          NIF {c.nif ?? "—"} · NISS {c.niss ?? "—"}
          {c.cc_numero && <> · CC {c.cc_numero}{c.cc_validade && ` (até ${dataPt(c.cc_validade)})`}</>}
          {c.tr_numero && <> · Título de residência {c.tr_numero}{c.tr_validade && ` (até ${dataPt(c.tr_validade)})`}</>}
          {c.data_saida && <> · saída {dataPt(c.data_saida)}</>}
        </p>
      </div>

      <div id="obras" className="cartao scroll-mt-4 space-y-2">
        <h2 className="font-semibold">Obras ({obras.length})</h2>
        {obras.length === 0 ? <p className="text-sm text-muted">Não está atribuído a nenhuma obra.</p> : (
          <ul className="space-y-1 text-sm">
            {obras.map((o) => (
              <li key={o.id}>
                <Link href={`/obras/${o.id}`} className="font-mono text-brand-ink hover:underline">{o.codigo}</Link> · {o.nome}
                <span className="text-xs text-muted"> · {ESTADOS_OBRA[o.estado]}{o.funcao && ` · ${o.funcao}`}</span>
              </li>
            ))}
          </ul>
        )}
        {podeTodos(s, "empresas", "ver") && <Link href={`/empresas/${c.empresa_id}#obras`} className="text-sm text-brand-ink hover:underline">{pode(s, "obras", "editar") ? "Atribuir a obras" : "Ver obras da empresa"}</Link>}
      </div>

      {!!viaturas?.length && (
        <div className="cartao">
          <h2 className="mb-2 font-semibold">Viatura</h2>
          <ul className="text-sm">
            {viaturas.map((v) => (
              <li key={v.id}>
                <Link href={`/viaturas/${v.id}`} className="font-mono text-brand-ink hover:underline">{v.matricula}</Link> · {v.marca} {v.modelo}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="cartao">
        <h2 className="mb-3 font-semibold">Ferramentas consigo ({ferramentas?.length ?? 0})</h2>
        {!ferramentas?.length ? (
          <p className="text-sm text-muted">Nenhuma ferramenta atribuída.</p>
        ) : (
          <table className="tabela">
            <thead><tr><th>N.º</th><th>Ferramenta</th><th>Categoria</th><th>Desde</th>{moverFerramentas && <th>Transferir</th>}</tr></thead>
            <tbody>
              {ferramentas.map((f) => (
                <tr key={f.id}>
                  <td className="font-mono text-xs">{f.n_inventario}</td>
                  <td><Link href={`/ferramentas/${f.id}`} className="text-brand-ink hover:underline">{f.marca} {f.nome}</Link></td>
                  <td className="text-xs">{f.categoria}</td>
                  <td className="text-xs">{dataPt(f.atribuida_em)}</td>
                  {moverFerramentas && <td className="min-w-56"><FormMovimento ferramentaId={f.id} atualId={id} colaboradores={colaboradores} compacto /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div id="documentos" className="cartao scroll-mt-4 space-y-3">
        <h2 className="font-semibold">Documentos</h2>
        {emFalta.length > 0 && (
          <p className="rounded-md bg-warning-tint px-3 py-2 text-sm text-warning">
            Em falta ou expirados: {emFalta.map((t) => t.nome).join(", ")}
          </p>
        )}
        <TabelaDocumentos docs={docs} apagar={docsQas} />
        {docsQas && <JuntarDocumentos tipos={tipos} donos={[{ entidade: "trabalhador", id: c.id, nome: c.nome }]} leituraAtiva={leituraAtiva} guardaFicheiros={guardaFicheiros} />}
      </div>

      {editar && <div className="cartao">
        <h2 className="mb-3 font-semibold">Editar trabalhador</h2>
        {/* O IBAN não vai para o browser de quem não o pode ver. */}
        <FormColaborador c={gerir ? c : { ...c, iban: null }} empresas={empresas} gerir={gerir} />
      </div>}

      {gerir && <div className="cartao">
        <h2 className="mb-1 font-semibold">Acesso à app</h2>
        {c.tem_conta ? (
          <p className="text-sm text-positive">Tem conta criada. Gerir acesso em <Link href="/utilizadores" className="underline">Utilizadores</Link>.</p>
        ) : c.email ? (
          <p className="text-sm text-muted">
            Ainda sem conta. Um ADMIN gera o link de acesso para {c.email} em{" "}
            <Link href="/utilizadores" className="text-brand-ink underline">Utilizadores</Link>.
          </p>
        ) : (
          <p className="text-sm text-warning">Adicione um email para este trabalhador poder entrar na app.</p>
        )}
      </div>}
    </div>
  );
}
