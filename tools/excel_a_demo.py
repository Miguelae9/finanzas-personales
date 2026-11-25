"""Convierte 'Registro Financiero.xlsx' (datos ficticios) en src/core/demo-data.json.
Uso: python3 tools/excel_a_demo.py ruta/al/Registro_Financiero.xlsx"""
import json, sys, re
import openpyxl

wb = openpyxl.load_workbook(sys.argv[1])

def num(v):
    if isinstance(v, (int, float)): return round(float(v), 2)
    if isinstance(v, str) and v.startswith('='):
        expr = v[1:]
        if re.fullmatch(r'[\d.\s+\-*/()]+', expr): return round(eval(expr), 2)
    return None

def d(v): return v.strftime('%Y-%m-%d')

gastos = []
for r in wb['Gastos'].iter_rows(min_row=2, values_only=True):
    if r[0]: gastos.append({'date': d(r[0]), 'cat': r[1], 'amount': num(r[2]), 'notes': r[3] or ''})

ws = wb['Ingresos']; ingresos = []
rows = list(ws.iter_rows(min_row=1, values_only=True))
cells = {}
for i, r in enumerate(rows, start=1):
    cells[f'C{i}'] = r[2]
for i, r in enumerate(rows[1:], start=2):
    if not r[0]: continue
    v = r[2]
    if isinstance(v, str) and v.startswith('='):
        expr = v[1:]
        for ref in re.findall(r'C\d+', expr): expr = expr.replace(ref, str(cells[ref]))
        v = eval(expr)
    ingresos.append({'date': d(r[0]), 'source': r[1], 'amount': round(float(v), 2)})

prestamos = []
for r in wb['Préstamos'].iter_rows(min_row=2, values_only=True):
    if hasattr(r[0], 'strftime'): prestamos.append({'date': d(r[0]), 'person': r[1], 'concept': r[2], 'amount': num(r[3]), 'repaid': num(r[4])})

historico = []
for r in wb['Histórico'].iter_rows(min_row=2, values_only=True):
    if r[0]: historico.append({'date': d(r[0]), 'liquid': round(r[1], 2), 'msci': round(r[2], 2), 'btc': round(r[3], 2), 'total': round(r[4], 2)})

out = {'gastos': gastos, 'ingresos': ingresos, 'prestamos': prestamos, 'historico': historico}
json.dump(out, open('src/core/demo-data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print({k: len(v) for k, v in out.items()})
