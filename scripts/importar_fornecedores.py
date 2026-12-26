#!/usr/bin/env python3
"""Gera o SQL para importar os fornecedores do ERP (CSV CODIGO;NOME;NUM_CONTRIBUINTE;TELEMOVEL;EMAIL)
e, opcionalmente, juntar os tipos de material e emails da lista mestre (Fornecedores_mestre_para_validar_v2.xlsx).
Idempotente: atualiza pelo código do ERP. Não apaga nada.
Uso: python3 scripts/importar_fornecedores.py fornecedores_erp.csv [mestre.xlsx] > fornecedores.sql
"""
import csv
import re
import sys
import unicodedata

SUFIXOS = r"\b(lda|limitada|s\.?\s?a|sa|unipessoal|unip|soc|sociedade|de|da|do|e|&|the|sl|slu|nv)\b"


def q(v):
    return "null" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"


def norm(t):
    t = unicodedata.normalize("NFKD", str(t or "")).encode("ascii", "ignore").decode().lower()
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    return " ".join(w for w in re.sub(SUFIXOS, " ", t).split())


def mestre(caminho):
    import openpyxl
    ws = openpyxl.load_workbook(caminho, data_only=True)["Fornecedores"]
    out = []
    for r in ws.iter_rows(min_row=3, values_only=True):
        if not r[0] or r[7] == "Não é fornecedor" or r[2] != "Fornecedor":
            continue
        nome = r[8] or r[0]
        emails = [e.strip() for e in str(r[1] or "").split(";") if "@" in e]
        out.append((norm(nome), r[4], emails[0] if emails else None))
    return [m for m in out if len(m[0]) >= 4]


def main(csv_erp, xlsx=None):
    m = mestre(xlsx) if xlsx else []
    linhas, juntos = [], 0
    for r in csv.DictReader(open(csv_erp, encoding="utf-8-sig"), delimiter=";"):
        nif = re.sub(r"\s", "", r["NUM_CONTRIBUINTE"] or "").upper()
        notas = []
        if not re.fullmatch(r"[0-9]{9}", nif) or nif in ("000000000", "999999990"):
            if nif and nif not in ("000000000", "999999990"):
                notas.append(f"NIF estrangeiro: {nif}")
            nif = None
        email = (r["EMAIL"] or "").strip().lower() or None
        n = norm(r["NOME"])
        # Lista mestre: o nome dela tem de aparecer no início do nome do ERP (ex.: "caiado" em "caiado s a").
        achado = next((x for x in m if n == x[0] or n.startswith(x[0] + " ")), None)
        if achado:
            juntos += 1
            if achado[1]:
                notas.append(f"Tipo de material: {achado[1]}")
            email = email or (achado[2].lower() if achado[2] else None)
        linhas.append((r["CODIGO"].strip(), " ".join(r["NOME"].split()), nif, (r["TELEMOVEL"] or "").strip() or None, email,
                       " · ".join(notas) or None))
    vals = ",\n".join(f"({q(c)},{q(nm)},{q(nf)},{q(t)},{q(e)},{q(nt)})" for c, nm, nf, t, e, nt in linhas)
    print(f"""insert into public.fornecedores (codigo_erp, nome, nif, telemovel, email, notas)
select * from (values
{vals}
) as v(codigo_erp, nome, nif, telemovel, email, notas)
on conflict (codigo_erp) do update set nome = excluded.nome, nif = coalesce(excluded.nif, public.fornecedores.nif),
  telemovel = coalesce(excluded.telemovel, public.fornecedores.telemovel), email = coalesce(public.fornecedores.email, excluded.email),
  notas = coalesce(public.fornecedores.notas, excluded.notas);""")
    print(f"-- {len(linhas)} fornecedores, {juntos} cruzados com a lista mestre", file=sys.stderr)


if __name__ == "__main__":
    main(*sys.argv[1:3])
