import { redirect } from "next/navigation";

/** Página antiga: os subempreiteiros estão agora em QAS > Empresas. */
export default function Subempreiteiros() {
  redirect("/empresas");
}
