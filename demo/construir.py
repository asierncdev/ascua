"""Genera las dos versiones sin servidor:

- demo/ascua-demo.html: demo en un solo archivo, con datos de ejemplo.
- docs/: la app de móvil que publica GitHub Pages. Guarda los datos en el teléfono.

    python demo/construir.py
"""
import base64
import json
import re
import shutil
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
                constante=nutrition.CONSTANTE, ejercicios=nutrition.EJERCICIOS, misiones=game.MISIONES, etapas=game.ETAPAS)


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
.tira.toca p{color:var(--tinta);font-weight:650;background:#FFE3A8;padding:.75rem 1rem}
.tira div{display:flex;flex-wrap:wrap;gap:.5rem}
main{padding-bottom:1rem}
"""
CUERPO = """</style></head><body>
<main id="vista"></main>
<aside class="tira"><p>Demo con datos de ejemplo. Lo que apuntes se queda solo en este navegador.</p>
<div><button class="secundario" id="evoluciona">Ver la siguiente etapa</button><button class="secundario" id="cero">Empezar de cero</button></div></aside>
<nav id="barra" hidden>
  <button data-ir="hoy">Cocina</button>
  <button data-ir="progreso">Progreso</button>
  <button class="apuntar" data-apuntar>Apuntar</button>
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


CABECERA_MOVIL = """<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<title>Ascua</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'self' https://api.anthropic.com https://world.openfoodfacts.org; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#1B3C9E">
<meta name="robots" content="noindex">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Ascua">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icono-192.png">
<link rel="apple-touch-icon" href="icono-192.png">
<style>
"""
TIRA_DEMO = CUERPO[CUERPO.index("<aside"):CUERPO.index("</aside>")]
TIRA_MOVIL = """<aside class="tira"><p>Tus datos se guardan solo en este móvil. Haz una copia de vez en cuando: si borras la app o los datos del navegador, se pierden.</p>
<div><button class="secundario" id="copiar">Guardar copia</button><button class="secundario" id="recuperar">Recuperar copia</button></div>
<input type="file" id="archivo" accept=".json,application/json" hidden>"""
FINAL_MOVIL = """
// Recordatorio de copia: a los 7 días de la última, o del primer uso.
const anotar = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const leerNota = k => { try { return localStorage.getItem(k); } catch { return null; } };
let recordado = false;
globalThis.ASCUA_TRAS_PINTAR = () => {
  if (motor.vacia()) return;
  if (!leerNota("ascua-copia") && !leerNota("ascua-desde")) anotar("ascua-desde", hoy());
  const copia = leerNota("ascua-copia"), dias = Math.round((new Date(hoy()) - new Date(copia || leerNota("ascua-desde") || hoy())) / 864e5), toca = dias >= 7;
  $(".tira").classList.toggle("toca", toca);
  $(".tira p").textContent = toca ? `Llevas ${dias} días sin guardar una copia. Tus datos están solo en este móvil.`
    : `Tus datos se guardan solo en este móvil. ${copia ? `Última copia: ${corto(copia, { day: "numeric", month: "long" })}.` : "Haz una copia de vez en cuando: si borras la app o los datos del navegador, se pierden."}`;
  if (toca && !recordado) { recordado = true; avisar("Toca guardar una copia: el botón está al final de la pantalla"); }
};
$("#copiar").onclick = async () => {
  if (motor.vacia()) return avisar("Todavía no hay datos que copiar");
  const hecha = () => { anotar("ascua-copia", hoy()); avisar("Copia guardada"); ASCUA_TRAS_PINTAR(); };
  const f = new File([motor.copia()], `ascua-${hoy()}.json`, { type: "application/json" });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return hecha(); } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); hecha();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
let pendiente = null;
$("#recuperar").onclick = () => $("#archivo").click();
$("#archivo").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  pendiente = await f.text();
  if (motor.vacia()) return recuperar();
  hoja.innerHTML = `<div class="hoja">${cabeza("¿Sustituir tus datos?")}<p>La copia «${esc(f.name)}» reemplazará todo lo que hay ahora en este móvil.</p><button class="principal" id="si">Sustituir por la copia</button></div>`;
  $("#si").onclick = () => { hoja.close(); recuperar(); };
  hoja.showModal();
};
function recuperar() {
  try { motor.restaurar(pendiente); datos = null; pantalla = "hoy"; dia = hoy(); cargar(); scrollTo(0, 0); avisar("Copia recuperada"); }
  catch (e) { avisar(e.message); }
}
}</script></body></html>
"""
SW = """// Red primero y copia guardada sin conexión.
const CACHE = "ascua-movil-1", BASE = ["./", "manifest.webmanifest", "icono-192.png", "icono-512.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith("ascua-") && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(k => k.put(e.request, c))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
"""


def construir(movil=False):
    est = RAIZ / "static"
    b64 = lambda p: base64.b64encode((est / p).read_bytes()).decode()
    css = (est / "estilo.css").read_text("utf-8")
    css = re.sub(r"url\((fonts/[\w-]+\.woff2)\)", lambda m: f"url(data:font/woff2;base64,{b64(m[1])})", css)
    css = css.replace("url(azulejo.svg)", f"url(data:image/svg+xml;base64,{b64('azulejo.svg')})")
    mascota = (est / "mascota.js").read_text("utf-8").replace("export function", "function")
    ia = re.sub(r"^export ", "", (est / "ia.js").read_text("utf-8"), flags=re.M)
    app = re.sub(r"^import .*\n", "", (est / "app.js").read_text("utf-8"), flags=re.M)
    datos = json.dumps(constantes(), ensure_ascii=False).replace("</", "<\\/")
    js = [f"const CONSTANTES = {datos};", (RAIZ / "demo/motor.js").read_text("utf-8"),
          (RAIZ / "demo/movil.js" if movil else RAIZ / "demo/demo.js").read_text("utf-8"), mascota, ia, app]
    cuerpo = CUERPO.replace(TIRA_DEMO, TIRA_MOVIL) if movil else CUERPO
    return ((CABECERA_MOVIL if movil else CABECERA) + css + TIRA + cuerpo + "\n".join(js)
            + (FINAL_MOVIL if movil else FINAL))


def construir_docs():
    docs, est = RAIZ / "docs", RAIZ / "static"
    docs.mkdir(exist_ok=True)
    (docs / "index.html").write_text(construir(movil=True), "utf-8")
    (docs / "sw.js").write_text(SW, "utf-8")
    (docs / ".nojekyll").touch()
    m = json.loads((est / "manifest.webmanifest").read_text("utf-8"))
    m["start_url"] = m["scope"] = "./"
    (docs / "manifest.webmanifest").write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    shutil.copytree(est / "zxing", docs / "zxing", dirs_exist_ok=True)
    for n in ("icono-192.png", "icono-512.png"):
        (docs / n).write_bytes((est / n).read_bytes())


if __name__ == "__main__":
    (RAIZ / "demo/ascua-demo.html").write_text(construir(), "utf-8")
    construir_docs()
