import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { menuPara } from "@/lib/menu";
import { lerMenus } from "@/lib/dados/menus";

export default async function Inicio() {
  const primeira = menuPara(await getSessao(), await lerMenus()).find((a) => !a.href.startsWith("/modulo/"));
  redirect(primeira?.href ?? "/conta");
}
