import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { menuPara } from "@/lib/menu";

export default async function Inicio() {
  const primeira = menuPara(await getSessao()).flatMap((a) => a.itens).find((i) => i.href);
  redirect(primeira?.href ?? "/conta");
}
