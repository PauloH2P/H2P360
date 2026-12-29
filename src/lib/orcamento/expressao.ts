// As regras da equipa foram escritas para .NET, onde \b e \w contam com letras acentuadas. Em JavaScript não contam:
// aqui traduzem-se, para "INSTALAÇÃO\b" dar o mesmo resultado nos dois lados.

const LETRA = "\\p{L}\\p{N}_";
const FRONTEIRA = `(?:(?<=[${LETRA}])(?![${LETRA}])|(?<![${LETRA}])(?=[${LETRA}]))`;
const cache = new Map<string, RegExp>();

export function expressao(padrao: string, ignorarCaixa = true): RegExp {
  const chave = `${ignorarCaixa ? "i" : ""}|${padrao}`;
  let r = cache.get(chave);
  if (r) return r;
  let s = "", classe = false;
  const p = padrao.replace(/\(\?i\)/g, "");
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "\\") {
      const d = p[++i];
      if (d === "b" && !classe) s += FRONTEIRA;
      else if (d === "w") s += classe ? LETRA : `[${LETRA}]`;
      else if (d === "W" && !classe) s += `[^${LETRA}]`;
      // com a opção "u" só se pode escapar o que tem significado
      else s += /[a-zA-Z0-9^$\\.*+?()[\]{}|/]/.test(d) || (classe && d === "-") ? c + d : d;
      continue;
    }
    if (c === "[" && !classe) classe = true;
    else if (c === "]" && classe) classe = false;
    s += c;
  }
  r = new RegExp(s, ignorarCaixa ? "iu" : "u");
  cache.set(chave, r);
  return r;
}
