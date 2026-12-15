"""Gera SQL de importação das ferramentas a partir do export Excel (assetListExport).
Uso: python3 scripts/importar_ferramentas.py <ficheiro.xlsx> > seed.sql
"""
import sys, datetime, openpyxl

def q(v):
    if v is None or (isinstance(v, str) and not v.strip()):
        return "null"
    if isinstance(v, datetime.datetime):
        return "'" + v.date().isoformat() + "'"
    return "'" + str(v).strip().replace("'", "''") + "'"

wb = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True)
rows = list(wb.worksheets[0].iter_rows(values_only=True))
head = [str(h).strip() for h in rows[0]]
idx = {h: i for i, h in enumerate(head)}
get = lambda r, k: r[idx[k]]

nomes = sorted({str(get(r, "COLABORADOR")).strip() for r in rows[1:] if get(r, "COLABORADOR")})
print("-- Colaboradores encontrados no export")
for n in nomes:
    print(f"insert into public.colaboradores (nome) select {q(n)} where not exists (select 1 from public.colaboradores where nome = {q(n)});")

print("\n-- Ferramentas")
for r in rows[1:]:
    if not get(r, "NOME DO PRODUTO"):
        continue
    colab = get(r, "COLABORADOR")
    colab_sql = f"(select id from public.colaboradores where nome = {q(colab)} limit 1)" if colab else "null"
    print(
        "insert into public.ferramentas (n_inventario, marca, prefixo, n_serie, ref_produto, nome, categoria, garantia, data_compra, etiqueta, notas, colaborador_id, atribuida_em) values ("
        + ", ".join([q(get(r, "N.º INVENTÁRIO")), q(get(r, "MARCA")), q(get(r, "PREFIXO")), q(get(r, "N.º SÉRIE")),
                     q(get(r, "REF. PRODUTO")), q(get(r, "NOME DO PRODUTO")), q(get(r, "CATEGORIA")),
                     q(get(r, "TIPO DE GARANTIA")), q(get(r, "DATA DE COMPRA")), q(get(r, "ETIQUETA ID")),
                     q(get(r, "NOTAS")), colab_sql, "now()" if colab else "null"])
        + ") on conflict (n_inventario) do nothing;"
    )

print("\n-- Histórico inicial")
print("""insert into public.movimentos_ferramenta (ferramenta_id, tipo, para_colaborador_id, notas)
select id, 'registo', colaborador_id, 'Importado do Excel' from public.ferramentas f
 where not exists (select 1 from public.movimentos_ferramenta m where m.ferramenta_id = f.id);""")
