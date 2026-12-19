import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { menuPara } from "@/lib/menu";
import { lerMenus } from "@/lib/dados/menus";

export default async function Inicio() {
  const primeira = menuPara(await getSessao(), await lerMenus()).flatMap((a) => a.itens).find((i) => i.href);
  redirect(primeira?.href ?? "/conta");
}
