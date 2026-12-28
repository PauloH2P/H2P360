import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { exigir, getSessao } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { obterOrcamento, orcamentoDaObra } from "@/lib/dados/comercial";
import { obterObra, podeNaObra } from "@/lib/dados/obras";
import { obterColaborador } from "@/lib/dados/colaboradores";
import { obterEmpresa } from "@/lib/dados/empresas";
import { obterViatura, podeVerViatura } from "@/lib/dados/viaturas";
import { FormAcao } from "@/components/FormAcao";
import { criarPastaOrcamento } from "../../../fluxo-acoes";
import { linkDoMenu, linkGuardadoServe, pastasDaPessoa, procurarPastas, type ChavePasta, type PastaEncontrada } from "@/lib/dados/pastas";

/** Criar a pasta de um orçamento a partir do modelo pode demorar. */
export const maxDuration = 90;

type Registo = { chave: ChavePasta; codigo: string; guardado: string | null; voltar: string; procurar?: () => Promise<PastaEncontrada[]>; podeCriar?: boolean };

/** O registo, só para quem o pode ver. */
async function obterRegisto(tipo: string, id: string): Promise<{ pessoa: string; registo: Registo | null }> {
  if (tipo === "orcamentos") {
    const s = await exigir("comercial", "ver");
    const o = await obterOrcamento(id);
    return { pessoa: s.colaborador.id, registo: o && { chave: "pasta_orcamentos", codigo: o.numero, guardado: o.pasta_sharepoint, voltar: `/orcamentos/${id}`, podeCriar: podeTodos(s, "comercial", "editar") } };
  }
  if (tipo === "obras" || tipo === "qas") {
    const s = await exigir("obras", "ver", "proprio");
    const o = await obterObra(id);
    if (!o || !podeNaObra(s, o, "ver")) return { pessoa: s.colaborador.id, registo: null };
    // Ao adjudicar, a obra herda a pasta do orçamento; essa não é a pasta da obra.
    const herdada = o.pasta_sharepoint && (await orcamentoDaObra(id))?.pasta_sharepoint === o.pasta_sharepoint;
    return { pessoa: s.colaborador.id, registo: tipo === "qas"
      ? { chave: "pasta_qas", codigo: o.codigo, guardado: null, voltar: `/obras/${id}` }
      : { chave: "pasta_obras", codigo: o.codigo, guardado: herdada ? null : o.pasta_sharepoint, voltar: `/obras/${id}` } };
  }
  if (tipo === "viaturas") {
    const s = await exigir("frota", "ver", "proprio");
    const v = await obterViatura(id);
    return { pessoa: s.colaborador.id, registo: v && podeVerViatura(s, v) ? { chave: "pasta_viaturas", codigo: v.matricula, guardado: null, voltar: `/viaturas/${id}` } : null };
  }
  if (tipo === "empresas") {
    const s = await exigir("empresas", "ver");
    const e = await obterEmpresa(id);
    return { pessoa: s.colaborador.id, registo: e?.e_subempreiteiro ? { chave: "pasta_empresas", codigo: e.nome, guardado: null, voltar: `/empresas/${id}`,
      procurar: () => pastasDaPessoa({ entidade: "subempreiteiro", empresa: e.nome }) } : null };
  }
  if (tipo === "trabalhadores") {
    // As mesmas regras da ficha: utilizadores vê todos; empresas vê os dos subempreiteiros.
    const s0 = await getSessao();
    const s = podeTodos(s0, "empresas", "ver") ? s0 : await exigir("trabalhadores", "ver");
    const c = await obterColaborador(id);
    const pode = c && (podeTodos(s, "trabalhadores", "ver") || (!c.empresa_propria && podeTodos(s, "empresas", "ver")));
    return { pessoa: s.colaborador.id, registo: pode ? { chave: c.empresa_propria ? "pasta_trabalhadores" : "pasta_empresas", codigo: c.nome, guardado: null, voltar: `/colaboradores/${id}`,
      procurar: () => pastasDaPessoa({ entidade: "trabalhador", nome: c.nome, numero: null, empresa: c.empresa, propria: c.empresa_propria }) } : null };
  }
  notFound();
}

/** Abre a pasta do registo no SharePoint. Só mostra página quando não há uma única pasta para abrir. */
export default async function PastaPage({ params }: PageProps<"/pasta/[tipo]/[id]">) {
  const { tipo, id } = await params;
  const { pessoa, registo: r } = await obterRegisto(tipo, id);
  if (!r) notFound();

  let pastas: PastaEncontrada[] = [];
  let destino: string | null = null;
  let erro: string | null = null;
  if (!(await dentroDoLimite(`pastas:${pessoa}`, 60, 60))) erro = "Demasiados pedidos seguidos. Aguarde um minuto.";
  else {
    try {
      if (r.guardado && (await linkGuardadoServe(r.guardado))) destino = r.guardado;
      else {
        pastas = await (r.procurar?.() ?? procurarPastas(r.chave, r.codigo));
        if (pastas.length === 1) destino = pastas[0].link;
      }
    } catch (e) {
      // Sem resposta do SharePoint, o link guardado continua a ser a melhor hipótese.
      if (r.guardado) destino = r.guardado;
      else erro = mensagemErro(e, "Não foi possível ler as pastas do SharePoint.");
    }
  }
  if (destino) redirect(destino);

  const menu = await linkDoMenu(r.chave);
  return (
    <div className="space-y-4">
      <Link href={r.voltar} className="text-sm text-brand-ink hover:underline">← Voltar</Link>
      <h1 className="text-2xl font-bold">Pasta de <span className="font-mono">{r.codigo}</span></h1>
      <div className="cartao space-y-3 text-sm">
        {erro ? <p role="alert" className="text-negative">{erro}</p>
          : pastas.length ? (
            <>
              <p>Há mais de uma pasta para {r.codigo}. Escolha a que quer abrir:</p>
              <ul className="space-y-1">
                {pastas.map((p) => <li key={p.link}><a href={p.link} className="text-brand-ink hover:underline">{p.nome}</a></li>)}
              </ul>
            </>
          ) : <p>Não encontrei nenhuma pasta para {r.codigo} no local definido em BACKOFFICE › Configurações.</p>}
        {!erro && !pastas.length && r.podeCriar && (
          <FormAcao acao={criarPastaOrcamento} botao="Criar a pasta a partir do modelo"><input type="hidden" name="id" value={id} /></FormAcao>
        )}
        {menu && <p><a href={menu} className="text-brand-ink hover:underline">Abrir a pasta geral</a></p>}
      </div>
    </div>
  );
}
