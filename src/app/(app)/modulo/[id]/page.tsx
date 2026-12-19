import { notFound } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { menuPara } from "@/lib/menu";

export default async function Modulo({ params }: PageProps<"/modulo/[id]">) {
  const { id } = await params;
  const area = menuPara(await getSessao()).find((a) => a.id === id);
  if (!area) notFound();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{area.titulo}</h1>
      <div className="cartao text-sm text-muted">
        Esta área ainda está em construção. Vai ter: {area.itens.map((i) => i.rotulo).join(", ")}.
      </div>
    </div>
  );
}
