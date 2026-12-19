import { redirect } from "next/navigation";

export default function PrimeiroAcesso() {
  redirect("/recuperar?primeiro=1");
}
