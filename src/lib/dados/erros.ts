/** Erro com mensagem segura para mostrar ao utilizador. Qualquer outro erro mostra uma mensagem genérica. */
export class ErroApp extends Error {}

export function mensagemErro(e: unknown, generica = "Não foi possível guardar. Tente novamente."): string {
  if (e instanceof ErroApp) return e.message;
  const codigo = (e as { code?: string })?.code;
  if (codigo === "23505") return "Já existe um registo com esse valor (duplicado).";
  if (codigo === "22P02" || codigo === "22007" || codigo === "22008") return "Algum dos valores não é válido.";
  console.error("[erro]", e);
  return generica;
}
