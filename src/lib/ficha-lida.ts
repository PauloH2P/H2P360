import { CAMPOS_LIDOS, eDataLida, palavras, type CampoLido, type DadoFicha } from "@/lib/qas";
import { ibanValido, nifValido } from "@/lib/validacao";

// Dados de um documento que preenchem a ficha do trabalhador: validar e comparar. Só usado no servidor (valida com zod).

const MAX_CAMPO: Partial<Record<CampoLido, number>> = { morada: 300, localidade: 100, nacionalidade: 60, categoria: 80 };

/** O valor pronto a gravar na ficha, ou null se não for válido para esse campo. */
export function normalizarLido(campo: CampoLido, v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  const junto = t.replace(/\s/g, "");
  if (!t) return null;
  if (eDataLida(campo)) return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && t >= "1920-01-01" && t <= "2100-12-31" ? t : null;
  switch (campo) {
    case "nif": { const n = junto.replace(/^PT/i, ""); return nifValido(n) ? n : null; }
    case "niss": return /^\d{11}$/.test(junto) ? junto : null;
    case "iban": return ibanValido(junto.toUpperCase()) ? junto.toUpperCase() : null;
    case "codigo_postal": return /^\d{4}-\d{3}$/.test(junto) ? junto : null;
    case "telefone": return t.length <= 30 && /^[0-9 +()-]+$/.test(t) ? t : null;
    case "email_pessoal": return t.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t.toLowerCase() : null;
    default: return t.length <= (MAX_CAMPO[campo] ?? 30) ? t : null;
  }
}

/**
 * Compara o que se leu com a ficha: só o que é diferente. Vem escolhido o que falta na ficha e o que pertence a um
 * documento de identificação renovado (validade posterior); o resto fica por escolher, para a pessoa decidir.
 */
export function compararFicha(lidos: readonly { campo: string; valor: string }[], ficha: Partial<Record<CampoLido, string | null>>): DadoFicha[] {
  const novos = new Map<CampoLido, string>();
  for (const l of lidos) {
    if (!Object.hasOwn(CAMPOS_LIDOS, l.campo)) continue;
    const v = normalizarLido(l.campo as CampoLido, l.valor);
    if (v) novos.set(l.campo as CampoLido, v);
  }
  const igual = (a: string, b: string) => palavras(a).join("") === palavras(b).join("");
  return [...novos].filter(([c, v]) => !ficha[c] || !igual(v, ficha[c])).map(([campo, valor]) => {
    const atual = ficha[campo] || null;
    const id = campo.match(/^(cc|passaporte|tr)_/)?.[1];
    const cv = `${id}_validade` as CampoLido;
    const renovado = !!id && !!novos.get(cv) && !!ficha[cv] && novos.get(cv)! > ficha[cv]!;
    return { campo, valor, atual, sugerido: !atual || renovado };
  });
}
