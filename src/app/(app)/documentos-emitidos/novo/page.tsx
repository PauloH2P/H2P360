import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { ambito, podeTipoDoc } from "@/lib/permissoes";
import { listaObras, listarArtigos } from "@/lib/dados/compras";
import { obrasParaEscolher } from "@/lib/dados/obras";
import { codigosUnidades } from "@/lib/dados/tabelas";
import { listaClientes, listaFornecedoresAtivos, listaMoradasAtivas, listaResponsaveis, listarSeries, listarTipos } from "@/lib/dados/docs";
import { listaMatriculas } from "@/lib/dados/viaturas";
import { leituraConfigurada } from "@/lib/leitura-ia";
import { precosParaDocumento } from "../../compras-acoes";
import { NovoDocumento as Form } from "@/components/NovoDocumento";

export default async function NovoDocumento({ searchParams }: PageProps<"/documentos-emitidos/novo">) {
  const s = await getSessao();
  const sp = await searchParams;
  const tipos = (await listarTipos(true)).filter((t) => podeTipoDoc(s, t.id, "criar"));
  if (!tipos.length) redirect("/documentos-emitidos");
  const natureza = typeof sp.natureza === "string" ? sp.natureza : undefined;
  const tipoInicial = (typeof sp.tipo === "string" && tipos.find((t) => t.id === sp.tipo)?.id) || tipos.find((t) => t.natureza === natureza)?.id;
  // Quem só cria requisições escolhe entre as obras a que está atribuído.
  const soReq = tipos.every((t) => t.natureza === "requisicao");
  const [series, obras, fornecedores, clientes, moradas, responsaveis, artigos, unidades, leitura, matriculas] = await Promise.all([
    listarSeries(), soReq ? obrasParaEscolher(s) : listaObras(), listaFornecedoresAtivos(), listaClientes(), listaMoradasAtivas(), listaResponsaveis(),
    listarArtigos({}), codigosUnidades(), leituraConfigurada(),
    ambito(s, "frota", "ver") === "todos" ? listaMatriculas() : [],
  ]);
  const fornecedor = typeof sp.fornecedor === "string" && fornecedores.some((f) => f.id === sp.fornecedor) ? sp.fornecedor : undefined;
  const precos = fornecedor ? await precosParaDocumento(fornecedor) : [];
  const obra = typeof sp.obra === "string" && obras.some((o) => o.id === sp.obra) ? sp.obra : undefined;
  return (
    <div className="space-y-4">
      <Link href="/documentos-emitidos" className="text-sm text-brand-ink hover:underline">← Voltar à lista</Link>
      <h1 className="text-2xl font-bold">Novo documento</h1>
      <Form tipos={tipos} series={series} obras={obras.map((o) => ({ id: o.id, codigo: o.codigo, nome: o.nome }))}
        fornecedores={fornecedores.map((f) => ({ id: f.id, nome: f.nome }))} clientes={clientes.map((c) => ({ id: c.id, nome: c.nome }))}
        moradas={moradas} responsaveis={responsaveis} unidades={unidades} leituraAtiva={leitura} matriculas={matriculas}
        artigos={artigos.map((a) => ({ id: a.id, referencia: a.referencia, designacao: a.designacao, unidade: a.unidade, preco_custo: a.preco_custo }))}
        inicial={{ tipo: tipoInicial, obra, fornecedor, precos, eu: s.colaborador.id }} />
    </div>
  );
}
