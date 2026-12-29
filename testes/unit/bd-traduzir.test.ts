import { describe, expect, test } from "vitest";
import { Ajuda, Json, montar } from "@/lib/bd/montar";
import { ErroTraducao, traduzir } from "@/lib/bd/traduzir";
import { lerLigacao } from "@/lib/bd/sqlserver";

const q = (partes: TemplateStringsArray, ...valores: unknown[]) => ({ partes: partes as readonly string[], valores });

describe("traduzir", () => {
  test.each([
    ["select 1", "SELECT 1"],
    ["select id from obras where nome = $1 limit 1", "SELECT [id] FROM [obras] WHERE [nome] = @p1 ORDER BY (SELECT NULL) OFFSET 0 ROWS FETCH NEXT 1 ROWS ONLY"],
    ["select id from colaboradores where ativo and not ativo", "SELECT [id] FROM [colaboradores] WHERE [ativo] = 1 AND NOT ([ativo] = 1)"],
    ["select perfil::text, count(*)::int as n from colaboradores group by 1", "SELECT CAST([perfil] AS nvarchar(max)) AS [perfil], CAST(COUNT(*) AS int) AS [n] FROM [colaboradores] GROUP BY CAST([perfil] AS nvarchar(max))"],
    ["select id from obras where id = any($1::uuid[])", "SELECT [id] FROM [obras] WHERE [id] IN (SELECT CAST([value] AS uniqueidentifier) FROM OPENJSON(@p1))"],
    ["delete from sessoes where expira_em < now() - interval '1 day'", "DELETE FROM [sessoes] WHERE [expira_em] < DATEADD(day, -(1), SYSUTCDATETIME())"],
    ["select now() + make_interval(secs => $1) as x", "SELECT DATEADD(second, @p1, SYSUTCDATETIME()) AS [x]"],
  ])("%s", (pg, ms) => expect(traduzir(pg).replace(/\s+/g, " ").replace(/;$/, "")).toBe(ms));

  test("on conflict passa a MERGE com bloqueio", () => {
    const s = traduzir("insert into unidades_medida (codigo, designacao) values ($1, $2) on conflict (codigo) do update set designacao = excluded.designacao");
    expect(s).toMatch(/^MERGE .*HOLDLOCK/);
  });
  test("o que está entre plicas nunca é interpretado", () => {
    expect(traduzir("select 'or 1=1 -- limit' as x")).toContain("N'or 1=1 -- limit'");
  });
  test.each(["select distinct on (a) a from obras", "select json_agg(a) from obras", "select pg_advisory_xact_lock(1)", "select a from obras where a ~ 'x'", "select (a from obras"])(
    "recusa em vez de adivinhar: %s", (s) => expect(() => traduzir(s)).toThrow(ErroTraducao));
});

describe("montar", () => {
  test("junta consultas dentro de consultas e numera os valores", () => {
    expect(montar(q`select 1 from a where x = ${1} ${q`and y = ${"b"}`} and z = ${null}`))
      .toEqual({ texto: "select 1 from a where x = $1 and y = $2 and z = $3", valores: [1, "b", null] });
  });
  test("insert, set e in", () => {
    expect(montar(q`insert into t ${new Ajuda([{ a: 1, b: 2 }, { a: 3 }], ["a", "b"])}`)).toEqual({ texto: 'insert into t ("a", "b") values ($1, $2), ($3, $4)', valores: [1, 2, 3, null] });
    expect(montar(q`update t set ${new Ajuda({ a: 1, b: undefined }, [])} where c in ${new Ajuda([7, 8], [])}`)).toEqual({ texto: 'update t set "a" = $1 where c in ($2, $3)', valores: [1, 7, 8] });
  });
  test("listas e objetos vão como JSON", () => {
    expect(montar(q`select ${["a"]}, ${new Json({ b: 1 })}`).valores).toEqual(['["a"]', '{"b":1}']);
  });
  test("muitas linhas vão num só parâmetro", () => {
    const r = montar(q`insert into t ${new Ajuda(Array.from({ length: 2000 }, (_, i) => ({ a: i })), [])}`);
    expect(r.valores).toHaveLength(1);
    expect(r.texto).toContain("__linhas($1, 'a')");
  });
  test("undefined e ajudas fora do sítio dão erro", () => {
    expect(() => montar(q`select ${undefined}`)).toThrow(ErroTraducao);
    expect(() => montar(q`select ${new Ajuda({ a: 1 }, [])}`)).toThrow(ErroTraducao);
  });
});

test("ligação no formato do Prisma, com caracteres especiais na password", () => {
  expect(lerLigacao("sqlserver://srv:1444;database=X;user=u;password={a;b=c}}d};encrypt=true;trustServerCertificate=true"))
    .toMatchObject({ server: "srv", port: 1444, database: "X", user: "u", password: "a;b=c}d", options: { encrypt: true, trustServerCertificate: true } });
});

describe("listas, JSON e apagar", () => {
  test("distinct on fica com a primeira linha de cada grupo", () => {
    expect(traduzir("select distinct on (a.x) a.x, a.y from t a order by a.x, a.z desc")).toMatch(/ROW_NUMBER\(\) OVER \(PARTITION BY \[a\]\.\[x\] ORDER BY .*DESC\).*WHERE \[__n\] = 1$/);
    expect(() => traduzir("select distinct on (a.x) a.x from t a order by a.y")).toThrow(ErroTraducao);
  });
  test("lista vazia do Postgres passa a []", () => {
    const s = traduzir("select coalesce((select array_agg(f.nome order by f.nome) from t f), '{}') as nomes");
    expect(s).toContain("'[]'");
    expect(s).toContain("AS [json:nomes]");
  });
  test("apagar uma linha de documento apaga primeiro as ligações, na mesma transação", () => {
    const s = traduzir("delete from documentos_linhas where id = $1");
    expect(s).toMatch(/^SET XACT_ABORT ON; BEGIN TRANSACTION; DELETE FROM \[documentos_linhas_ligacoes\].*DELETE FROM \[documentos_linhas\] WHERE \[id\] = @p1; COMMIT;$/);
  });
  test("apagar um mapa chega aos preços das propostas", () => {
    const s = traduzir("delete from mapas where id = $1");
    expect(s.indexOf("DELETE FROM [proposta_precos]")).toBeGreaterThan(0);
    expect(s.indexOf("DELETE FROM [proposta_precos]")).toBeLessThan(s.indexOf("DELETE FROM [mapas]"));
  });
});
