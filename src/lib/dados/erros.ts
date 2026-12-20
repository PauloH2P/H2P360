/** Erro com mensagem segura para mostrar ao utilizador. Qualquer outro erro mostra uma mensagem genérica. */
export class ErroApp extends Error {}

export function mensagemErro(e: unknown, generica = "Não foi possível guardar. Tente novamente."): string {
  if (e instanceof ErroApp) return e.message;
  const codigo = (e as { code?: string })?.code;
  // Mensagens levantadas pelas funções da própria base de dados (raise exception).
  if (codigo === "P0001" && typeof (e as { message?: unknown }).message === "string") return (e as { message: string }).message;
  if (codigo === "23505") return "Já existe um registo com esse valor (duplicado).";
  if (codigo === "23503") return "Não é possível: o valor escolhido não existe ou o registo está a ser usado noutro sítio.";
  if (codigo === "22P02" || codigo === "22007" || codigo === "22008") return "Algum dos valores não é válido.";
  console.error("[erro]", e);
  return generica;
}
