"""Descobre em que página do PDF cai cada título com id (h2/h3) e grava src/<doc>.paginas.js.

O Edge gera o PDF com sumário de marcadores (--generate-pdf-document-outline); este script lê os
marcadores com o pypdf, casa pelo texto do título e escreve window.PAGINAS = {id: página}.
Uso (chamado pelo build.ps1):  python docs/manual/tools/paginas.py guia-de-instalacao
"""
import html
import re
import sys
from pathlib import Path

from pypdf import PdfReader

root = Path(__file__).resolve().parent.parent
doc = sys.argv[1]
src = (root / "src" / f"{doc}.html").read_text(encoding="utf-8")
reader = PdfReader(str(root / f"{doc}.pdf"))


def norm(s: str) -> str:
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    return re.sub(r"\s+", " ", s).strip().lower()


found: list[tuple[str, int]] = []


def walk(items):
    for it in items:
        if isinstance(it, list):
            walk(it)
        else:
            found.append((norm(it.title), reader.get_destination_page_number(it) + 1))


walk(reader.outline)

pages = {}
for m in re.finditer(r'<h([23])[^>]*\bid="([^"]+)"[^>]*>(.*?)</h\1>', src, re.S):
    title = norm(m.group(3))
    hit = next((p for t, p in found if t == title and p > 2), None)
    if hit:
        pages[m.group(2)] = hit
    else:
        print(f"aviso: sem página para #{m.group(2)} ({title})")

out = root / "src" / f"{doc}.paginas.js"
# Formato igual ao do Prettier (chave sem aspas quando é identificador, senão aspas simples; uma
# por linha, vírgula final) e fora do ESLint.
def key(k: str) -> str:
    return k if re.fullmatch(r"[A-Za-z_$][\w$]*", k) else f"'{k}'"


body = "".join(f"  {key(k)}: {v},\n" for k, v in sorted(pages.items()))
out.write_text(
    "/* eslint-disable -- gerado por tools/paginas.py a partir do PDF; não edite à mão */\n"
    f"window.PAGINAS = {{\n{body}}};\n",
    encoding="utf-8",
    newline="\n",  # LF, como o resto do repositório (Prettier)
)
print(f"{doc}: {len(reader.pages)} páginas, {len(pages)} títulos no sumário")
