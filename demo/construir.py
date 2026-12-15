"""Genera demo/ascua-demo.html: la app en un solo archivo, sin servidor.

    python demo/construir.py
"""
import base64
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from app import game, nutrition  # noqa: E402
from app.foods import FOODS  # noqa: E402

CAMPOS = ("nombre", "grupo", "kcal", "proteina", "hidratos", "grasa", "racion_g", "racion")


def constantes():
    foods = [dict(zip(CAMPOS, f), id=i, propio=0) for i, f in enumerate(FOODS, 1)]
    return dict(foods=sorted(foods, key=lambda f: f["nombre"]), actividad=nutrition.ACTIVIDAD,
                ajuste=nutrition.AJUSTE, proteina=nutrition.PROTEINA_POR_KG, minimo=nutrition.MINIMO,
                constante=nutrition.CONSTANTE, misiones=game.MISIONES, etapas=game.ETAPAS)


CABECERA = """<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<title>Ascua, demo</title>
<meta name="claude:search" content="Demo de Ascua, un diario de calorías gamificado para el móvil. Se rellena un perfil con altura, peso y objetivo, se apuntan comidas y una mascota de fuego en pixel-art sube de nivel y evoluciona dentro de un horno de azulejos azules. Contador de calorías, macros y misiones diarias.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
"""
TIRA = """
.tira{max-width:34rem;margin:0 auto;padding:1rem 1rem 8rem}
.tira p{font-size:.875rem;color:var(--suave);margin-bottom:.75rem}
.tira div{display:flex;flex-wrap:wrap;gap:.5rem}
main{padding-bottom:1rem}
"""
CUERPO = """</style></head><body>
<main id="vista"></main>
<aside class="tira"><p>Demo con datos de ejemplo. Lo que apuntes se queda solo en este navegador.</p>
<div><button class="secundario" id="evoluciona">Ver la siguiente etapa</button><button class="secundario" id="cero">Empezar de cero</button></div></aside>
<nav id="barra" hidden>
  <button data-ir="hoy">Cocina</button>
  <button class="apuntar" data-apuntar>Apuntar comida</button>
  <button data-ir="perfil">Perfil</button>
</nav>
<dialog id="hoja"></dialog>
<div id="aviso" role="status" aria-live="polite"></div>
<script>{
"""
FINAL = """
$("#evoluciona").onclick = () => {
  if (motor.vacia()) return avisar("Primero completa el perfil");
  motor.etapaSiguiente(hoy()); pantalla = "hoy"; cargar(); scrollTo(0, 0);
};
$("#cero").onclick = () => { motor.reiniciar(); datos = null; dia = hoy(); pantalla = "hoy"; cargar(); scrollTo(0, 0); };
}</script></body></html>
"""


def construir():
    est = RAIZ / "static"
    b64 = lambda p: base64.b64encode((est / p).read_bytes()).decode()
    css = (est / "estilo.css").read_text("utf-8")
    css = re.sub(r"url\((fonts/[\w-]+\.woff2)\)", lambda m: f"url(data:font/woff2;base64,{b64(m[1])})", css)
    css = css.replace("url(azulejo.svg)", f"url(data:image/svg+xml;base64,{b64('azulejo.svg')})")
    mascota = (est / "mascota.js").read_text("utf-8").replace("export function", "function")
    app = re.sub(r"^import .*\n", "", (est / "app.js").read_text("utf-8"))
    datos = json.dumps(constantes(), ensure_ascii=False).replace("</", "<\\/")
    js = [f"const CONSTANTES = {datos};", (RAIZ / "demo/motor.js").read_text("utf-8"),
          (RAIZ / "demo/demo.js").read_text("utf-8"), mascota, app]
    return CABECERA + css + TIRA + CUERPO + "\n".join(js) + FINAL


if __name__ == "__main__":
    (RAIZ / "demo/ascua-demo.html").write_text(construir(), "utf-8")
