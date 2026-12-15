"""La demo repite las reglas en JavaScript: aquí se comprueba que da lo mismo que el servidor."""
import json
import shutil
import subprocess
import sys
from datetime import date, timedelta
from itertools import product
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

RAIZ = Path(__file__).parent.parent
sys.path.insert(0, str(RAIZ / "demo"))
from construir import constantes  # noqa: E402

from app.main import app  # noqa: E402


def sin_id(x):
    """Los id se numeran distinto en cada versión; todo lo demás debe coincidir."""
    if isinstance(x, dict):
        return {k: sin_id(v) for k, v in x.items() if k not in ("id", "ids")}
    return [sin_id(v) for v in x] if isinstance(x, list) else x


@pytest.mark.skipif(not shutil.which("node"), reason="necesita Node")
def test_demo_igual_que_servidor(tmp_path, monkeypatch):
    hoy, ayer = date.today(), date.today() - timedelta(days=1)
    perfiles = [dict(genero=g, edad=33, altura=171, peso=p, actividad=a, objetivo=o) for g, p, a, o in product(
        ("hombre", "mujer", "otro"), (48, 63.5, 118), ("sedentario", "alto"), ("perder", "mantener", "ganar"))]
    comidas = [(ayer, "desayuno", 1, 173), (ayer, "comida", 23, 333), (ayer, "cena", 50, 77),
               (hoy, "comida", 60, 210), (hoy, "cena", 14, 400), (hoy, "picoteo", 72, 33.5)]
    pasos = [("PUT", f"perfil?hoy={hoy}", perfiles[0])]
    pasos += [("POST", "entradas", dict(dia=str(d), comida=c, alimento_id=i, gramos=g)) for d, c, i, g in comidas]
    for p in perfiles:
        pasos += [("PUT", f"perfil?hoy={hoy}", p)] + [("GET", f"estado?dia={d}&hoy={hoy}", None) for d in (hoy, ayer)]
    pasos += [("PUT", f"peso?hoy={hoy}", dict(dia=str(d), peso=p)) for d, p in ((ayer, 70.5), (hoy, 69.2))]
    pasos += [("PUT", "agua", dict(dia=str(hoy), ml=750)), ("DELETE", f"peso/{hoy}?hoy={hoy}", None)]
    pasos += [("POST", "ejercicios", dict(dia=str(d), tipo=t, minutos=m, hora="18:30"))
              for d, t, m in ((ayer, "caminar", 47), (hoy, "bici", 33), (hoy, "pesas", 50))]
    pasos += [("GET", f"progreso?hasta={hoy}&dias=30", None), ("GET", f"estado?dia={hoy}&hoy={hoy}", None)]
    vistos = [dict(nombre="Salmón", grupo="proteina", gramos=137, kcal=206, proteina=22, hidratos=0, grasa=12.4),
              dict(nombre="Brócoli", grupo="verdura", gramos=95.5, kcal=35, proteina=2.4, hidratos=7.2, grasa=0.4)]
    pasos += [("POST", "entradas/varias", dict(dia=str(hoy), comida="cena", hora="21:10", alimentos=vistos)),
              ("GET", f"estado?dia={hoy}&hoy={hoy}", None)]
    pasos += [("GET", "alimentos?q=pan", None), ("DELETE", "entradas/2", None), ("GET", f"estado?dia={ayer}&hoy={hoy}", None)]

    monkeypatch.setenv("ASCUA_DB", str(tmp_path / "t.db"))
    with TestClient(app) as c:
        esperado = []
        for m, r, b in pasos:
            x = c.request(m, "/api/" + r, json=b)
            assert x.status_code < 300, x.text
            esperado.append(x.json() if x.content else None)
    guion = (RAIZ / "demo/motor.js").read_text("utf-8") + """
const {C,pasos}=JSON.parse(require('fs').readFileSync(0,'utf8'));
(async()=>{const m=crearMotor(C,()=>null,()=>{}),o=[];for(const [a,r,b] of pasos)o.push(await m.api(r,a,b)??null);console.log(JSON.stringify(o))})()"""
    sal = subprocess.run(["node", "-e", guion], input=json.dumps(dict(C=constantes(), pasos=pasos)),
                         capture_output=True, text=True, encoding="utf-8")
    assert sal.returncode == 0, sal.stderr
    for paso, a, b in zip(pasos, esperado, json.loads(sal.stdout), strict=True):
        assert sin_id(a) == sin_id(b), paso


def test_interfaz_conoce_todos_los_ejercicios():
    from app.nutrition import EJERCICIOS
    js = (RAIZ / "static/app.js").read_text("utf-8")
    linea = next(x for x in js.splitlines() if x.startswith("const EJERCICIOS"))
    for clave, (nombre, _) in EJERCICIOS.items():
        assert f'{clave}: "{nombre}"' in linea
