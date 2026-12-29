import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { montar } from "@/lib/bd/montar";
import { traduzir } from "@/lib/bd/traduzir";

/**
 * Todas as consultas da app têm de servir também para o SQL Server. Aqui passam pelo tradutor as que estão
 * escritas inteiras num só sql`…` (as feitas de pedaços só se veem nos testes e2e com MOTOR=sqlserver).
 */
function ficheiros(d: string): string[] {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => {
    const p = path.join(d, f.name);
    return f.isDirectory() ? ficheiros(p) : /\.tsx?$/.test(p) && !p.includes(path.join("lib", "bd")) ? [p] : [];
  });
}

test("as consultas da app traduzem-se para SQL Server", () => {
  const erros: string[] = [];
  let n = 0;
  for (const f of ficheiros("src")) {
    const s = ts.createSourceFile(f, fs.readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true);
    const ver = (no: ts.Node) => {
      if (ts.isTaggedTemplateExpression(no) && /^(sql|tx)$/.test(no.tag.getText())) {
        const t = no.template;
        const textos = ts.isNoSubstitutionTemplateLiteral(t) ? [t.text] : [t.head.text, ...t.templateSpans.map((x) => x.literal.text)];
        const valores = ts.isNoSubstitutionTemplateLiteral(t) ? [] : t.templateSpans.map((x) => x.expression.getText());
        // Pedaços de consulta: sql`…`, sql(…), funções que devolvem pedaços e ajudas guardadas numa variável
        const pedacos = valores.some((v, i) => /\b(sql|tx)\s*[(`<]|^\w+\([^)]*\)$/.test(v) || /insert into \w+( as \w+)? $/.test(textos[i]));
        if (/^\s*(select|insert|update|delete|with)\b/i.test(textos[0]) && !pedacos) {
          n++;
          try {
            traduzir(montar({ partes: textos, valores: valores.map(() => null) }).texto);
          } catch (e) {
            erros.push(`${f}:${s.getLineAndCharacterOfPosition(no.getStart()).line + 1} ${(e as Error).message}`);
          }
        }
      }
      ts.forEachChild(no, ver);
    };
    ver(s);
  }
  expect(erros).toEqual([]);
  expect(n).toBeGreaterThan(200);
});
