import { afterAll, describe, expect, test, vi } from "vitest";

/**
 * Login, permissões, menus e dashboard contra um SQL Server a sério. Só corre com BD_SQLSERVER_TESTE definido
 * (ver testes/preparar-sqlserver.sh); usa os dados de testes/semear.sql.
 */
const URL_BD = process.env.BD_SQLSERVER_TESTE;
vi.mock("react", async (o) => ({ ...(await o<object>()), cache: (f: unknown) => f }));
if (URL_BD) Object.assign(process.env, { DATABASE_URL: URL_BD, APP_URL: "http://localhost:3000" });

const COLAB = "22222222-2222-2222-2222-222222222222";
const ADMIN = "11111111-1111-1111-1111-111111111111";

describe.skipIf(!URL_BD)("SQL Server", async () => {
  if (!URL_BD) return;
  const { sql } = await import("@/lib/db");
  const contas = await import("@/lib/dados/contas");
  const perm = await import("@/lib/dados/permissoes");
  const { lerMenus, guardarItemBD } = await import("@/lib/dados/menus");
  const dash = await import("@/lib/dados/dashboard");
  const { MODULOS } = await import("@/lib/permissoes");
  const { dentroDoLimite } = await import("@/lib/seguranca/limites");
  afterAll(() => sql.end());

  test("tipos como no Postgres", async () => {
    const [r] = await sql`select id, ativo, created_at, cc_validade, custo_hora::float8 as custo from colaboradores where id = ${COLAB}`;
    expect(r).toMatchObject({ id: COLAB, ativo: true, cc_validade: null });
    expect(r.created_at).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    expect(Math.abs(Date.now() - Date.parse(r.created_at))).toBeLessThan(86400_000);
  });

  test("transação: consultas em paralelo, e um erro desfaz tudo", async () => {
    await expect(sql.begin(async (tx) => {
      await Promise.all([1, 2, 3].map((n) => tx`insert into unidades_medida (codigo, designacao) values (${"T" + n}, ${"x"})`));
      throw new Error("parar");
    })).rejects.toThrow("parar");
    expect(await sql`select codigo from unidades_medida where codigo in ('T1', 'T2', 'T3')`).toHaveLength(0);
  });

  test("códigos de erro do Postgres", async () => {
    await expect(sql`insert into perfis (codigo, nome) select codigo, nome from perfis where codigo = 'ADMIN'`).rejects.toMatchObject({ code: "23505" });
    await expect(sql`insert into contas (colaborador_id, password_hash) values (${"99999999-9999-9999-9999-999999999999"}, 'x')`).rejects.toMatchObject({ code: "23503" });
    await expect(sql`select 1 from nao_existe`).rejects.toMatchObject({ code: "42P01" });
    await expect(sql`select 1 from obras where id = ${"abc"}`).rejects.toMatchObject({ code: "22P02" });
  });

  test("falhas de login bloqueiam à 5.ª e desbloqueiam", async () => {
    const id = "33333333-3333-3333-3333-333333333333";
    await contas.desbloquearConta(id);
    const r: boolean[] = [];
    for (let i = 0; i < contas.MAX_FALHAS; i++) r.push(await contas.registarFalha(id));
    expect(r).toEqual([false, false, false, false, true]);
    expect((await contas.contaPorEmail("BCRYPT@teste.pt"))?.bloqueada).toBe(true);
    await contas.desbloquearConta(id);
    expect((await contas.contaPorEmail("bcrypt@teste.pt"))?.bloqueada).toBe(false);
  });

  test("limite de pedidos conta certo com pedidos em simultâneo", async () => {
    const r = await Promise.all(Array.from({ length: 8 }, () => dentroDoLimite("teste:" + process.pid, 5, 60)));
    expect(r.filter(Boolean)).toHaveLength(5);
  });

  test("guardar os níveis de acesso muda permissões, documentos e menus", async () => {
    const { itens, daBD } = await lerMenus();
    expect(daBD).toBe(true);
    const comPagina = itens.filter((i) => i.pagina && i.visivel);
    const docs = await perm.lerPermissoesDocs("QAS");
    const antes = await perm.lerPermissoes("QAS");
    await perm.guardarNiveisBD("QAS", [comPagina[0].id!], [{ modulo: "obras", acao: "ver", ambito: "todos" }], docs.map((d) => ({ ...d, ver: "todos" as const })));
    // Os módulos antigos (ex.: encomendas) não estão no formulário e ficam como estavam
    expect((await perm.lerPermissoes("QAS")).filter((l) => (MODULOS as readonly string[]).includes(l.modulo))).toEqual([{ modulo: "obras", acao: "ver", ambito: "todos" }]);
    expect((await perm.lerPermissoesDocs("QAS")).every((d) => d.ver === "todos")).toBe(true);
    const depois = (await lerMenus()).itens;
    expect(depois.filter((i) => i.pagina && i.visivel && i.perfis!.includes("QAS")).map((i) => i.id)).toEqual([comPagina[0].id]);
    expect(depois.find((i) => i.id === comPagina[0].id)!.perfis!.filter((p) => p !== "QAS").sort()).toEqual(comPagina[0].perfis!.filter((p) => p !== "QAS").sort());
    // Repor
    await perm.guardarNiveisBD("QAS", comPagina.filter((i) => i.perfis!.includes("QAS")).map((i) => i.id!), antes.filter((l) => (MODULOS as readonly string[]).includes(l.modulo)) as never, [...docs]);
    expect(await perm.lerPermissoes("QAS")).toHaveLength(antes.length);
  });

  test("menus e dashboard guardam listas", async () => {
    const i = (await lerMenus()).itens[0];
    await guardarItemBD(i.id!, { ...i, perfis: ["ADMIN", "QAS"] } as never);
    expect((await lerMenus()).itens.find((x) => x.id === i.id)!.perfis).toEqual(["ADMIN", "QAS"]);
    await guardarItemBD(i.id!, i as never);
    await dash.guardarEscolhaBD(ADMIN, ["ferramentas"]);
    await dash.guardarEscolhaBD(ADMIN, ["ferramentas", "sessoes"]);
    expect(await dash.lerEscolha(ADMIN)).toEqual(["ferramentas", "sessoes"]);
  });

  test("documentos_todos inclui os números da ficha do trabalhador", async () => {
    await sql`update colaboradores set cc_numero = '123', cc_validade = '2030-01-31' where id = ${COLAB}`;
    const [d] = await sql`select id, origem, ativo, data_validade from documentos_todos where entidade_id = ${COLAB}`;
    // O mesmo id que o Postgres dá: md5(id || tipo)
    const { createHash } = await import("node:crypto");
    expect(d).toMatchObject({ origem: "ficha", ativo: true, data_validade: "2030-01-31" });
    expect(d.id.replace(/-/g, "")).toBe(createHash("md5").update(COLAB + "cartao_cidadao").digest("hex"));
    await sql`update colaboradores set cc_numero = null, cc_validade = null where id = ${COLAB}`;
  });
});
