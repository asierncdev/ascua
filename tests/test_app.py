from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app import game, nutrition
from app.foods import FOODS
from app.main import app

HOY = date.today()
PERFIL = dict(genero="hombre", edad=30, altura=180, peso=80, actividad="moderado", objetivo="mantener")


@pytest.fixture
def c(tmp_path, monkeypatch):
    monkeypatch.setenv("ASCUA_DB", str(tmp_path / "t.db"))
    with TestClient(app) as cliente:
        yield cliente


def estado(c, dia=HOY, hoy=HOY):
    return c.get("/api/estado", params={"dia": dia, "hoy": hoy}).json()


def perfil(c, **k):
    return c.put("/api/perfil", params={"hoy": HOY}, json=PERFIL | k)


def apunta(c, q, gramos, comida="comida", dia=HOY):
    a = c.get("/api/alimentos", params={"q": q}).json()[0]
    return c.post("/api/entradas", json=dict(dia=str(dia), comida=comida, alimento_id=a["id"], gramos=gramos))


def test_mifflin():
    # 10*80 + 6.25*180 - 5*30 + 5 = 1780; x1.55 = 2759
    assert nutrition.basal("hombre", 30, 180, 80) == 1780
    assert nutrition.objetivo_diario(PERFIL)["kcal"] == 2760


def test_nunca_baja_del_reposo():
    for genero in ("hombre", "mujer", "otro"):
        for peso in (45, 60, 90, 150):
            p = PERFIL | dict(genero=genero, peso=peso, actividad="sedentario", objetivo="perder")
            o = nutrition.objetivo_diario(p)
            assert o["kcal"] >= nutrition.MINIMO[genero]
            assert o["kcal"] >= nutrition.basal(genero, 30, 180, peso) - 5


def test_peso_bajo_no_recibe_deficit():
    p = PERFIL | dict(peso=55)
    assert nutrition.objetivo_diario(p | {"objetivo": "perder"})["kcal"] == nutrition.objetivo_diario(p)["kcal"]
    assert nutrition.objetivo_diario(p | {"objetivo": "perder"})["aviso"]


def test_catalogo_coherente():
    assert len({f[0] for f in FOODS}) == len(FOODS)
    for n, g, kcal, p, h, gr, racion, _ in FOODS:
        assert p + h + gr <= 101, n
        if n in ("Cerveza", "Vino tinto"):  # el alcohol aporta el resto
            continue
        assert abs(kcal - (4 * p + 4 * h + 9 * gr)) <= max(20, kcal * 0.15), n


def test_flujo_y_calculo(c):
    assert estado(c)["perfil"] is None
    assert apunta(c, "huevo", 100).status_code == 409
    assert perfil(c).status_code == 200
    assert apunta(c, "platano", 200).status_code == 201
    e = estado(c)
    assert e["total"]["kcal"] == 178
    assert e["juego"]["xp"] == 20
    c.delete(f"/api/entradas/{e['entradas'][0]['id']}")
    assert estado(c)["juego"]["xp"] == 0


def test_repetir_no_da_mas_experiencia(c):
    perfil(c)
    for _ in range(5):
        apunta(c, "cafe solo", 50)
    assert estado(c)["juego"]["xp"] == 20


def test_mision_de_rango_solo_al_cerrar_y_no_premia_comer_poco(c):
    perfil(c)
    apunta(c, "aceite de oliva", 2760 / 884 * 100)
    def rango(hoy):
        return next(m for m in estado(c, HOY, hoy)["misiones"] if m["clave"] == "rango")["hecha"]
    assert not rango(HOY)
    assert rango(HOY + timedelta(days=1))
    c.delete("/api/entradas/1")
    apunta(c, "lechuga", 100)
    assert not rango(HOY + timedelta(days=1))


def test_cambiar_perfil_no_toca_dias_pasados(c):
    perfil(c)
    ayer = HOY - timedelta(days=1)
    apunta(c, "huevo", 100, dia=ayer)
    antes = estado(c, ayer)["objetivo"]
    perfil(c, peso=110)
    assert estado(c, ayer)["objetivo"] == antes
    assert estado(c)["objetivo"] != antes


def test_validaciones(c):
    perfil(c)
    assert perfil(c, edad=12).status_code == 422
    assert apunta(c, "huevo", 0).status_code == 422
    assert apunta(c, "huevo", 50, dia=HOY + timedelta(days=5)).status_code == 422
    nuevo = dict(nombre="Barrita", kcal=400, proteina=30, hidratos=40, grasa=13)
    assert c.post("/api/alimentos", json=nuevo).status_code == 201
    assert c.post("/api/alimentos", json=nuevo | {"nombre": "barrita"}).status_code == 409
    assert c.post("/api/alimentos", json=nuevo | {"nombre": "X", "grasa": 90}).status_code == 422


def test_niveles():
    assert game.estado(0)["nivel"] == 1
    assert game.estado(99)["nivel"] == 1
    assert game.estado(100)["nivel"] == 2
    assert game.estado(300)["nombre_etapa"] == "Ascua"
    assert game.estado(50 * 15 * 14)["proxima_etapa"] is None


def test_peso_actualiza_perfil_y_conserva_historial(c):
    perfil(c)
    p = {"hoy": HOY}
    ayer = HOY - timedelta(days=1)
    antes = estado(c)["objetivo"]
    c.put("/api/peso", params=p, json=dict(dia=str(ayer), peso=90))  # un peso antiguo no manda
    assert estado(c)["perfil"]["peso"] == 80 and estado(c)["objetivo"] == antes
    c.put("/api/peso", params=p, json=dict(dia=str(HOY), peso=78.5))
    assert estado(c)["perfil"]["peso"] == 78.5 and estado(c)["objetivo"] != antes
    assert c.delete(f"/api/peso/{HOY}", params=p).status_code == 204
    assert estado(c)["perfil"]["peso"] == 90
    assert c.delete(f"/api/peso/{ayer}", params=p).status_code == 409


def test_agua_ejercicio_y_hora(c):
    perfil(c)
    objetivo = estado(c)["objetivo"]
    c.put("/api/agua", json=dict(dia=str(HOY), ml=500))
    r = c.post("/api/ejercicios", json=dict(dia=str(HOY), tipo="correr", minutos=30, hora="19:05"))
    assert r.json()["kcal"] == 392  # 9,8 x 80 kg x 0,5 h
    a = c.get("/api/alimentos", params={"q": "huevo"}).json()[0]
    malo = dict(dia=str(HOY), comida="cena", alimento_id=a["id"], gramos=50, hora="25:00")
    assert c.post("/api/entradas", json=malo).status_code == 422
    c.post("/api/entradas", json=malo | {"hora": "21:30"})
    e = estado(c)
    assert (e["agua"], e["entradas"][0]["hora"], len(e["ejercicios"])) == (500, "21:30", 1)
    assert e["objetivo"] == objetivo  # el ejercicio no cambia lo que toca comer
    p = c.get("/api/progreso", params={"hasta": HOY, "dias": 7}).json()
    assert len(p["dias"]) == 7 and p["dias"][0]["kcal"] is None
    assert (p["dias"][-1]["agua"], p["dias"][-1]["minutos"]) == (500, 30)


def test_migra_base_anterior(tmp_path, monkeypatch):
    import sqlite3
    ruta = tmp_path / "v1.db"
    con = sqlite3.connect(ruta)
    con.executescript("""
      CREATE TABLE perfil (id INTEGER PRIMARY KEY, genero TEXT, edad INTEGER, altura REAL, peso REAL, actividad TEXT, objetivo TEXT);
      INSERT INTO perfil VALUES (1,'hombre',30,180,80,'moderado','mantener');
      CREATE TABLE entradas (id INTEGER PRIMARY KEY, dia TEXT, comida TEXT, nombre TEXT, grupo TEXT, gramos REAL, kcal REAL, proteina REAL, hidratos REAL, grasa REAL);
      INSERT INTO entradas VALUES (1,'2026-01-01','cena','Huevo','proteina',55,78.7,6.9,0.4,5.2);""")
    con.commit()
    con.close()
    monkeypatch.setenv("ASCUA_DB", str(ruta))
    for _ in range(2):
        with TestClient(app) as cliente:
            assert estado(cliente, date(2026, 1, 1))["entradas"][0]["hora"] is None
            assert len(cliente.get("/api/progreso", params={"hasta": HOY}).json()["pesos"]) == 1
