import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { listaColaboradores } from "@/lib/dados/colaboradores";
import { listarCategorias, movimentosFerramenta, obterFerramenta } from "@/lib/dados/ferramentas";
import { ESTADOS, MOVIMENTOS, dataPt } from "@/lib/tipos";
import { FormMovimento } from "@/components/FormMovimento";
import { FormFerramenta } from "@/components/FormFerramenta";

export default async function FerramentaPage({ params }: PageProps<"/ferramentas/[id]">) {
  const { id } = await params;
  const s = await getSessao();
  const f = await obterFerramenta(id);
  // Um colaborador só pode ver as ferramentas que tem consigo (o resto "não existe" para ele).
  if (!f || (!s.admin && f.colaborador?.id !== s.colaborador.id)) notFound();
  const [movs, colaboradores, categorias] = await Promise.all([
    movimentosFerramenta(id, s.admin ? undefined : s.colaborador.id),
    listaColaboradores(),
    s.admin ? listarCategorias() : Promise.resolve([] as string[]),
  ]);
  const podeMover = s.admin || f.colaborador?.id === s.colaborador.id;

  const info: [string, string | null][] = [
    ["N.º inventário", f.n_inventario], ["Categoria", f.categoria], ["N.º série", f.n_serie],
    ["Referência", f.ref_produto], ["Garantia", f.garantia], ["Data de compra", dataPt(f.data_compra)],
    ["Estado", ESTADOS[f.estado] ?? f.estado], ["Notas", f.notas],
  ];

  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="text-sm text-marca hover:underline">← Ferramentas</Link>
      <div>
        <h1 className="text-2xl font-bold">{f.marca} {f.nome}</h1>
        <p className="text-slate-600">
          {f.colaborador ? <>Com <strong>{f.colaborador.nome}</strong> desde {dataPt(f.atribuida_em)}</> : "Em armazém"}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="cartao md:col-span-2">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {info.map(([k, v]) => (
              <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd>{v || "—"}</dd></div>
            ))}
          </dl>
        </div>
        {podeMover && (
          <div className="cartao">
            <h2 className="mb-3 font-semibold">Transferir</h2>
            <FormMovimento ferramentaId={f.id} atualId={f.colaborador?.id ?? null} colaboradores={colaboradores} />
          </div>
        )}
      </div>

      <div className="cartao">
        <h2 className="mb-3 font-semibold">Histórico</h2>
        <ol className="space-y-2 text-sm">
          {movs.map((m) => (
            <li key={m.id} className="border-l-2 border-marca/30 pl-3">
              <div className="text-xs text-slate-500">{dataPt(m.created_at, true)}{m.autor && ` · por ${m.autor.nome}`}</div>
              <div>
                <strong>{MOVIMENTOS[m.tipo] ?? m.tipo}</strong>
                {m.tipo !== "registo" && <>: {m.de?.nome ?? "Armazém"} → {m.para?.nome ?? "Armazém"}</>}
                {m.tipo === "registo" && m.para && <>: com {m.para.nome}</>}
              </div>
              {m.notas && <div className="text-slate-600">{m.notas}</div>}
            </li>
          ))}
        </ol>
      </div>

      {s.admin && (
        <details className="cartao">
          <summary className="cursor-pointer font-semibold">Editar dados da ferramenta</summary>
          <div className="mt-4"><FormFerramenta f={f} categorias={categorias} /></div>
        </details>
      )}
    </div>
  );
}
