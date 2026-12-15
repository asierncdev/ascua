import os
import sqlite3
from contextlib import contextmanager
from datetime import date
from pathlib import Path

from .foods import FOODS

ESQUEMA = """
CREATE TABLE IF NOT EXISTS perfil (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  genero TEXT NOT NULL, edad INTEGER NOT NULL, altura REAL NOT NULL,
  peso REAL NOT NULL, actividad TEXT NOT NULL, objetivo TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS alimentos (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL UNIQUE, grupo TEXT NOT NULL,
  kcal REAL NOT NULL, proteina REAL NOT NULL, hidratos REAL NOT NULL, grasa REAL NOT NULL,
  racion_g REAL NOT NULL, racion TEXT NOT NULL, propio INTEGER NOT NULL DEFAULT 0);
-- Cada entrada copia sus valores: cambiar un alimento no altera el historial.
CREATE TABLE IF NOT EXISTS entradas (
  id INTEGER PRIMARY KEY, dia TEXT NOT NULL, comida TEXT NOT NULL, nombre TEXT NOT NULL,
  grupo TEXT NOT NULL, gramos REAL NOT NULL, kcal REAL NOT NULL, proteina REAL NOT NULL,
  hidratos REAL NOT NULL, grasa REAL NOT NULL);
CREATE INDEX IF NOT EXISTS entradas_dia ON entradas(dia);
-- Objetivo vigente cada día: cambiar el perfil no altera los días pasados.
CREATE TABLE IF NOT EXISTS objetivos (
  dia TEXT PRIMARY KEY, kcal INTEGER NOT NULL, proteina INTEGER NOT NULL,
  hidratos INTEGER NOT NULL, grasa INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pesos (dia TEXT PRIMARY KEY, peso REAL NOT NULL);
CREATE TABLE IF NOT EXISTS agua (dia TEXT PRIMARY KEY, ml INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ejercicios (
  id INTEGER PRIMARY KEY, dia TEXT NOT NULL, hora TEXT, tipo TEXT NOT NULL,
  minutos INTEGER NOT NULL, kcal INTEGER NOT NULL);
"""


def ruta():
    return Path(os.environ.get("ASCUA_DB", "data/ascua.db"))


@contextmanager
def conexion():
    con = sqlite3.connect(ruta())
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def iniciar():
    ruta().parent.mkdir(parents=True, exist_ok=True)
    with conexion() as con:
        con.executescript(ESQUEMA)
        # Bases de datos creadas antes de que se guardaran la hora y el peso.
        if "hora" not in {f["name"] for f in con.execute("PRAGMA table_info(entradas)")}:
            con.execute("ALTER TABLE entradas ADD COLUMN hora TEXT")
        con.execute("INSERT INTO pesos SELECT ?, peso FROM perfil WHERE NOT EXISTS (SELECT 1 FROM pesos)",
                    (date.today().isoformat(),))
        con.executemany(
            "INSERT OR IGNORE INTO alimentos(nombre,grupo,kcal,proteina,hidratos,grasa,racion_g,racion)"
            " VALUES (?,?,?,?,?,?,?,?)", FOODS)
