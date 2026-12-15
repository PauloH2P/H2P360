"""Extrai do ControloViaturas.xlsx (uma folha por viatura) um JSON compacto para importação.
Uso: python3 scripts/extrair_viaturas.py ControloViaturas.xlsx > viaturas.json
"""
import sys, json, datetime, openpyxl

MESES = {m: i + 1 for i, m in enumerate(["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO",
                                         "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"])}

def d(v):
    return v.date().isoformat() if isinstance(v, datetime.datetime) else None

def n(v):
    try:
        return int(float(v)) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None

def s(v):
    return str(v).strip() if v not in (None, "") else None

wb = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True)
resumo = {}
for r in list(wb["RESUMO"].iter_rows(values_only=True))[5:]:
    if r[1]:
        resumo[str(r[1]).strip()] = r
out = []
for ws in wb.worksheets:
    if ws.title in ("RESUMO", "CUSTOS MANUTENÇÃO"):
        continue
    rows = [list(r) + [None] * 14 for r in ws.iter_rows(values_only=True)]
    a1 = " ".join(str(x) for x in rows[0][:3] if x)
    mat = ws.title.strip()
    vendida = "VENDIDA" in a1.upper()
    lab = {str(r[0]).strip().upper(): r for r in rows[:12] if r[0]}
    g = lambda k, c=1: lab.get(k, [None] * 14)[c]
    v = {
        "m": mat, "ma": s(g("MARCA")), "mo": s(g("MODELO")), "dm": d(g("DATA MATRICULA")),
        "iuc": MESES.get((s(g("MÊS IUC")) or "").upper()), "da": d(g("DATA AQUISIÇÃO H2P")),
        "ka": n(g("KM AQUISIÇÃO H2P")), "kr": n(g("KM PROXIMA REVISÃO")), "kt": n(g("KM PROXIMA REVISÃO", 5)),
        "ipo": d(g("DATA PRÓXIMA IPO")), "e": "vendida" if vendida else "ativa",
        "c": [], "k": [], "o": [],
    }
    # Condutores: a partir da linha a seguir a "Condutor"
    ini = next((i for i, r in enumerate(rows) if s(r[0]) == "Condutor"), None)
    if ini is not None:
        for r in rows[ini + 1:]:
            if s(r[0]) and d(r[1]):
                v["c"].append([s(r[0]), d(r[1]), s(r[2])])
    for r in rows[9:]:
        if d(r[4]) and n(r[5]):
            v["k"].append([d(r[4]), n(r[5])])
        if s(r[11]):
            v["o"].append([d(r[10]), s(r[11])])
    out.append(v)
print(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
