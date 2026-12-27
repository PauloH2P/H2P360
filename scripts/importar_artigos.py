#!/usr/bin/env python3
"""Gera o SQL para importar famílias e artigos a partir do Excel "Artigos h2plus.xlsx"
(colunas ref, design, familia, unidade, faminome, Visivel APP). Idempotente: atualiza pela referência.
Uso: python3 scripts/importar_artigos.py "Artigos h2plus.xlsx" > artigos.sql
"""
import sys
import openpyxl

UNIDADES = {"un", "m", "m2", "m3", "ml", "kg", "t", "l", "cx", "rolo", "cj", "vg", "h", "dia"}
CORRIGE_UN = {"on": "un", "none": "un", "": "un"}


def q(v):
    return "null" if v is None else "'" + str(v).replace("'", "''") + "'"


def main(caminho):
    ws = openpyxl.load_workbook(caminho, data_only=True).active
    familias, artigos = {}, {}
    for r in ws.iter_rows(min_row=2, values_only=True):
        ref = str(r[0] or "").strip()
        if not ref:
            continue
        design = " ".join(str(r[1] or "").split())
        fam = str(r[2] or "").strip().upper() or None
        un = str(r[3] or "").strip().lower()
        un = CORRIGE_UN.get(un, un)
        if un not in UNIDADES:
            un = "un"
        faminome = " ".join(str(r[4] or "").split())
        visivel = str(r[5] or "SIM").strip().upper() != "NÃO"
        if fam:
            nome = faminome.split(" - ", 1)[1] if " - " in faminome else faminome.capitalize()
            if nome or fam not in familias:
                familias[fam] = nome or fam
        if design in ("", "--"):
            # Linha genérica da família (ex.: "AP --"): a família fica criada e o artigo serve para texto livre.
            fam = ref.upper()
            familias.setdefault(fam, fam)
            design = f"Genérico {fam} (descrever na linha)"
        artigos[ref] = (ref, design, fam, un, visivel)

    # Um só comando (cabe numa chamada de SQL do Supabase).
    fams = ",\n".join(f"({q(c)},{q(n)})" for c, n in sorted(familias.items()))
    arts = ",\n".join(f"({q(r)},{q(d)},{q(f)},{q(u)},{'true' if v else 'false'})" for r, d, f, u, v in artigos.values())
    print(f"""with f as (insert into public.familias (codigo, nome) values
{fams}
on conflict (codigo) do update set nome = excluded.nome where public.familias.nome = public.familias.codigo returning 1)
insert into public.artigos (referencia, designacao, familia_codigo, unidade, visivel_app)
select v.* from (values
{arts}
) as v(referencia, designacao, familia_codigo, unidade, visivel_app), (select count(*) from f) x
on conflict (referencia) do update set designacao = excluded.designacao, familia_codigo = excluded.familia_codigo,
  unidade = excluded.unidade, visivel_app = excluded.visivel_app;""")
    print(f"-- {len(familias)} famílias, {len(artigos)} artigos", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1])
