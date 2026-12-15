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
    }


@app.put("/api/perfil")
def guardar_perfil(p: Perfil, hoy: date):
    comprobar_dia(hoy)
    with db.conexion() as con:
        d = p.model_dump()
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
        valores = [nutrition.redondear(a[m] * e.gramos / 100, 1) for m in MACROS]
        cur = con.execute(
            "INSERT INTO entradas(dia,comida,nombre,grupo,gramos,kcal,proteina,hidratos,grasa)"
            " VALUES (?,?,?,?,?,?,?,?,?)",
            (e.dia.isoformat(), e.comida, a["nombre"], a["grupo"], e.gramos, *valores))
        return {"id": cur.lastrowid}


@app.delete("/api/entradas/{entrada_id}", status_code=204)
def borrar(entrada_id: int):
    with db.conexion() as con:
        if not con.execute("DELETE FROM entradas WHERE id=?", (entrada_id,)).rowcount:
            raise HTTPException(404, "Esa entrada ya no existe")


app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "static", html=True), name="web")
