import unicodedata
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator

from . import db, game, nutrition

MACROS = ("kcal", "proteina", "hidratos", "grasa")
HORA = r"^([01]\d|2[0-3]):[0-5]\d$"


@asynccontextmanager
async def vida(_app):
    db.iniciar()
    yield


app = FastAPI(title="Ascua", lifespan=vida)


class Perfil(BaseModel):
    genero: Literal["hombre", "mujer", "otro"]
    edad: int = Field(ge=18, le=100)
    altura: float = Field(ge=120, le=230)
    peso: float = Field(ge=30, le=300)
    actividad: Literal["sedentario", "ligero", "moderado", "alto"]
    objetivo: Literal["perder", "mantener", "ganar"]


class Alimento(BaseModel):
    nombre: str = Field(min_length=1, max_length=80)
    kcal: float = Field(ge=0, le=900)
    proteina: float = Field(ge=0, le=100)
    hidratos: float = Field(ge=0, le=100)
    grasa: float = Field(ge=0, le=100)
    racion_g: float = Field(default=100, gt=0, le=3000)

    @model_validator(mode="after")
    def suma(self):
        if self.proteina + self.hidratos + self.grasa > 101:
            raise ValueError("La suma de proteína, hidratos y grasa no puede pasar de 100 g")
        return self


class Entrada(BaseModel):
    dia: date
    comida: Literal["desayuno", "comida", "cena", "picoteo"]
    alimento_id: int
    gramos: float = Field(gt=0, le=3000)
    hora: str | None = Field(default=None, pattern=HORA)


class Detectado(BaseModel):
    """Alimento reconocido en una foto: valores por 100 g, sin pasar por el catálogo."""
    nombre: str = Field(min_length=1, max_length=80)
    grupo: Literal["proteina", "legumbre", "cereal", "lacteo", "verdura", "fruta", "grasa", "plato",
                   "dulce", "bebida"]
    gramos: float = Field(gt=0, le=3000)
    kcal: float = Field(ge=0, le=900)
    proteina: float = Field(ge=0, le=100)
    hidratos: float = Field(ge=0, le=100)
    grasa: float = Field(ge=0, le=100)


class Varias(BaseModel):
    dia: date
    comida: Literal["desayuno", "comida", "cena", "picoteo"]
    hora: str | None = Field(default=None, pattern=HORA)
    alimentos: list[Detectado] = Field(min_length=1, max_length=20)


class Peso(BaseModel):
    dia: date
    peso: float = Field(ge=30, le=300)


class Agua(BaseModel):
    dia: date
    ml: int = Field(ge=0, le=10000)


class Ejercicio(BaseModel):
    dia: date
    tipo: Literal[tuple(nutrition.EJERCICIOS)]
    minutos: int = Field(ge=1, le=600)
    hora: str | None = Field(default=None, pattern=HORA)


def sin_tildes(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if not unicodedata.combining(c))


def leer_perfil(con):
    f = con.execute("SELECT genero,edad,altura,peso,actividad,objetivo FROM perfil").fetchone()
    return dict(f) if f else None


def fijar_objetivo(con, dia, obj, sobrescribir=False):
    modo = "REPLACE" if sobrescribir else "IGNORE"
    con.execute(f"INSERT OR {modo} INTO objetivos VALUES (?,?,?,?,?)",
                (dia.isoformat(), *(obj[m] for m in MACROS)))


def comprobar_dia(dia):
    # Un día de margen: el móvil y el servidor pueden estar en husos distintos.
    if dia > date.today() + timedelta(days=1):
        raise HTTPException(422, "No se puede apuntar comida en días futuros")


@app.get("/api/estado")
def estado(dia: date, hoy: date):
    with db.conexion() as con:
        perfil = leer_perfil(con)
        if not perfil:
            return {"perfil": None}
        actual = nutrition.objetivo_diario(perfil)
        objetivos = {f["dia"]: dict(f) for f in con.execute("SELECT * FROM objetivos")}
        por_dia = {}
        for f in con.execute("SELECT * FROM entradas ORDER BY id"):
            por_dia.setdefault(f["dia"], []).append(dict(f))
        agua = con.execute("SELECT ml FROM agua WHERE dia=?", (dia.isoformat(),)).fetchone()
        ejercicios = [dict(f) for f in con.execute(
            "SELECT * FROM ejercicios WHERE dia=? ORDER BY id", (dia.isoformat(),))]

    xp = 0
    for d, entradas in por_dia.items():
        ms = game.misiones_del_dia(entradas, objetivos.get(d, actual), d < hoy.isoformat())
        xp += sum(m["xp"] for m in ms if m["hecha"])

    clave = dia.isoformat()
    entradas = por_dia.get(clave, [])
    objetivo = {m: objetivos.get(clave, actual)[m] for m in MACROS}
    return {
        "perfil": perfil, "objetivo": objetivo, "gasto": actual["gasto"], "aviso": actual["aviso"],
        "entradas": entradas,
        "total": {m: nutrition.redondear(sum(e[m] for e in entradas), 1) for m in MACROS},
        "misiones": game.misiones_del_dia(entradas, objetivo, dia < hoy),
        "juego": game.estado(xp),
        "dias": len(por_dia),
        "agua": agua["ml"] if agua else 0, "ejercicios": ejercicios,
    }


@app.put("/api/perfil")
def guardar_perfil(p: Perfil, hoy: date):
    comprobar_dia(hoy)
    with db.conexion() as con:
        d = p.model_dump()
        antes = leer_perfil(con)
        if not antes or antes["peso"] != d["peso"]:
            con.execute("INSERT OR REPLACE INTO pesos VALUES (?,?)", (hoy.isoformat(), d["peso"]))
        con.execute("INSERT OR REPLACE INTO perfil VALUES "
                    "(1,:genero,:edad,:altura,:peso,:actividad,:objetivo)", d)
        obj = nutrition.objetivo_diario(d)
        fijar_objetivo(con, hoy, obj, sobrescribir=True)
    return obj


@app.get("/api/alimentos")
def alimentos(q: str = Query(default="", max_length=80)):
    with db.conexion() as con:
        filas = [dict(f) for f in con.execute("SELECT * FROM alimentos ORDER BY propio DESC, nombre")]
        usos = {f[0]: f[1] for f in con.execute("SELECT nombre, COUNT(*) FROM entradas GROUP BY nombre")}
    palabras = sin_tildes(q).split()
    filas = [f for f in filas if all(p in sin_tildes(f["nombre"]) for p in palabras)]
    inicio = sin_tildes(q).strip()
    filas.sort(key=lambda f: (-usos.get(f["nombre"], 0),
                              not sin_tildes(f["nombre"]).startswith(inicio)))
    return filas[:40]


@app.post("/api/alimentos", status_code=201)
def crear_alimento(a: Alimento):
    nombre = a.nombre.strip()
    if not nombre:
        raise HTTPException(422, "Escribe un nombre")
    with db.conexion() as con:
        nombres = {sin_tildes(f[0]) for f in con.execute("SELECT nombre FROM alimentos")}
        if sin_tildes(nombre) in nombres:
            raise HTTPException(409, "Ya existe un alimento con ese nombre")
        cur = con.execute(
            "INSERT INTO alimentos(nombre,grupo,kcal,proteina,hidratos,grasa,racion_g,racion,propio)"
            " VALUES (?,?,?,?,?,?,?,?,1)",
            (nombre, "propio", a.kcal, a.proteina, a.hidratos, a.grasa, a.racion_g, "1 ración"))
        return dict(con.execute("SELECT * FROM alimentos WHERE id=?", (cur.lastrowid,)).fetchone())


@app.post("/api/entradas", status_code=201)
def apuntar(e: Entrada):
    comprobar_dia(e.dia)
    with db.conexion() as con:
        perfil = leer_perfil(con)
        if not perfil:
            raise HTTPException(409, "Completa antes tu perfil")
        a = con.execute("SELECT * FROM alimentos WHERE id=?", (e.alimento_id,)).fetchone()
        if not a:
            raise HTTPException(404, "Ese alimento no existe")
        fijar_objetivo(con, e.dia, nutrition.objetivo_diario(perfil))
        return {"id": insertar(con, e, dict(a) | {"gramos": e.gramos})}


def insertar(con, e, a):
    valores = [nutrition.redondear(a[m] * a["gramos"] / 100, 1) for m in MACROS]
    return con.execute(
        "INSERT INTO entradas(dia,comida,nombre,grupo,gramos,kcal,proteina,hidratos,grasa,hora)"
        " VALUES (?,?,?,?,?,?,?,?,?,?)",
        (e.dia.isoformat(), e.comida, a["nombre"], a["grupo"], a["gramos"], *valores, e.hora)).lastrowid


@app.post("/api/entradas/varias", status_code=201)
def apuntar_varias(v: Varias):
    comprobar_dia(v.dia)
    with db.conexion() as con:
        fijar_objetivo(con, v.dia, nutrition.objetivo_diario(exigir_perfil(con)))
        return {"ids": [insertar(con, v, a.model_dump()) for a in v.alimentos]}


@app.delete("/api/entradas/{entrada_id}", status_code=204)
def borrar(entrada_id: int):
    with db.conexion() as con:
        if not con.execute("DELETE FROM entradas WHERE id=?", (entrada_id,)).rowcount:
            raise HTTPException(404, "Esa entrada ya no existe")



def aplicar_ultimo_peso(con, hoy):
    """El perfil usa siempre el peso más reciente, y el objetivo cambia desde hoy."""
    peso = con.execute("SELECT peso FROM pesos ORDER BY dia DESC LIMIT 1").fetchone()["peso"]
    perfil = leer_perfil(con)
    if perfil["peso"] != peso:
        con.execute("UPDATE perfil SET peso=?", (peso,))
        fijar_objetivo(con, hoy, nutrition.objetivo_diario(perfil | {"peso": peso}), sobrescribir=True)


def exigir_perfil(con):
    perfil = leer_perfil(con)
    if not perfil:
        raise HTTPException(409, "Completa antes tu perfil")
    return perfil


@app.put("/api/peso")
def guardar_peso(p: Peso, hoy: date):
    comprobar_dia(p.dia)
    with db.conexion() as con:
        exigir_perfil(con)
        con.execute("INSERT OR REPLACE INTO pesos VALUES (?,?)", (p.dia.isoformat(), p.peso))
        aplicar_ultimo_peso(con, hoy)
    return p


@app.delete("/api/peso/{dia}", status_code=204)
def borrar_peso(dia: date, hoy: date):
    with db.conexion() as con:
        if con.execute("SELECT COUNT(*) FROM pesos").fetchone()[0] < 2:
            raise HTTPException(409, "Tiene que quedar al menos un peso")
        con.execute("DELETE FROM pesos WHERE dia=?", (dia.isoformat(),))
        aplicar_ultimo_peso(con, hoy)


@app.put("/api/agua")
def guardar_agua(a: Agua):
    comprobar_dia(a.dia)
    with db.conexion() as con:
        con.execute("INSERT OR REPLACE INTO agua VALUES (?,?)", (a.dia.isoformat(), a.ml))
    return a


@app.post("/api/ejercicios", status_code=201)
def apuntar_ejercicio(e: Ejercicio):
    comprobar_dia(e.dia)
    with db.conexion() as con:
        kcal = nutrition.gasto_ejercicio(e.tipo, e.minutos, exigir_perfil(con)["peso"])
        cur = con.execute("INSERT INTO ejercicios(dia,hora,tipo,minutos,kcal) VALUES (?,?,?,?,?)",
                          (e.dia.isoformat(), e.hora, e.tipo, e.minutos, kcal))
        return {"id": cur.lastrowid, "kcal": kcal}


@app.delete("/api/ejercicios/{ejercicio_id}", status_code=204)
def borrar_ejercicio(ejercicio_id: int):
    with db.conexion() as con:
        if not con.execute("DELETE FROM ejercicios WHERE id=?", (ejercicio_id,)).rowcount:
            raise HTTPException(404, "Ese ejercicio ya no existe")


@app.get("/api/progreso")
def progreso(hasta: date, dias: int = Query(default=7, ge=1, le=366)):
    lista = [(hasta - timedelta(days=i)).isoformat() for i in range(dias - 1, -1, -1)]
    with db.conexion() as con:
        entre = (lista[0], lista[-1])
        comida = {f["dia"]: f for f in con.execute(
            "SELECT dia, SUM(kcal) kcal, SUM(proteina) proteina FROM entradas"
            " WHERE dia BETWEEN ? AND ? GROUP BY dia", entre)}
        metas = {f["dia"]: f["kcal"] for f in con.execute("SELECT * FROM objetivos WHERE dia BETWEEN ? AND ?", entre)}
        agua = {f["dia"]: f["ml"] for f in con.execute("SELECT * FROM agua WHERE dia BETWEEN ? AND ?", entre)}
        ejercicio = {f["dia"]: f["m"] for f in con.execute(
            "SELECT dia, SUM(minutos) m FROM ejercicios WHERE dia BETWEEN ? AND ? GROUP BY dia", entre)}
        pesos = [dict(f) for f in con.execute("SELECT * FROM pesos ORDER BY dia")]
    return {"pesos": pesos, "dias": [{
        "dia": d,
        "kcal": nutrition.redondear(comida[d]["kcal"]) if d in comida else None,
        "proteina": nutrition.redondear(comida[d]["proteina"]) if d in comida else None,
        "objetivo": metas.get(d), "agua": agua.get(d, 0), "minutos": ejercicio.get(d, 0),
    } for d in lista]}


app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "static", html=True), name="web")
