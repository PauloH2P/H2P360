import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { exigir } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { env } from "@/lib/env";
import { listarFerramentas } from "@/lib/dados/ferramentas";
import { listarViaturas } from "@/lib/dados/viaturas";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Cabecalho, lerId } from "@/components/Campos";

/** Etiquetas com QR code para colar: todas, ou só uma com ?id=. O código abre a ficha na app. */
export default async function EtiquetasPage({ params, searchParams }: PageProps<"/etiquetas/[tipo]">) {
  const { tipo } = await params;
  if (tipo !== "ferramentas" && tipo !== "viaturas") notFound();
  const id = lerId((await searchParams).id);
  const modulo = tipo === "ferramentas" ? "equipamentos" : "frota";
  const s = await exigir(modulo, "ver", id ? "proprio" : "todos");
  const todos = tipo === "ferramentas"
    ? (await listarFerramentas({})).map((f) => ({ id: f.id, dono: f.colaborador?.id ?? null, linha1: f.n_inventario ?? "sem n.º", linha2: [f.marca, f.nome].filter(Boolean).join(" ") }))
    : (await listarViaturas({ estado: id ? undefined : "ativa" })).map((v) => ({ id: v.id, dono: v.colaborador?.id ?? null, linha1: v.matricula, linha2: [v.marca, v.modelo].filter(Boolean).join(" ") }));
  const lista = todos.filter((x) => (!id || x.id === id) && pode(s, modulo, "ver", x.dono));
  if (id && !lista.length) notFound();
  const etiquetas = await Promise.all(lista.map(async (x) => ({
    ...x, svg: await QRCode.toString(`${env().APP_URL.replace(/\/$/, "")}/${tipo}/${x.id}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }),
  })));
  return (
    <div className="space-y-4">
      <div className="print:hidden"><Cabecalho titulo={`Etiquetas de ${tipo}`}><BotaoImprimir /></Cabecalho></div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
        {etiquetas.map((e) => (
          <li key={e.id} className="break-inside-avoid rounded-md border border-line bg-white p-2 text-center">
            <div className="mx-auto w-28" dangerouslySetInnerHTML={{ __html: e.svg }} />
            <div className="font-mono text-sm font-bold">{e.linha1}</div>
            <div className="truncate text-xs">{e.linha2}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
