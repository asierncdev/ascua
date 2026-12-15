"""Reglas del juego.

La experiencia no se guarda: se calcula siempre a partir del diario. Así borrar y
volver a apuntar un alimento no da puntos extra. Ninguna misión premia comer menos:
la de calorías exige llegar al objetivo tanto como no pasarse, y solo se valora
cuando el día ha terminado.
"""
from .nutrition import redondear

MISIONES = {
    "primer": ("Enciende el fuego", "Apunta tu primera comida del día", 20),
    "comidas": ("Tres leños", "Apunta algo en tres comidas distintas", 30),
    "verde": ("De la huerta", "Come dos raciones de fruta o verdura", 20),
    "proteina": ("Brasa fuerte", "Llega a tu proteína del día", 30),
    "rango": ("Fuego estable", "Acaba el día cerca de tu objetivo, sin quedarte corto", 40),
}
ETAPAS = [(1, "Chispa"), (3, "Ascua"), (6, "Llama"), (10, "Hoguera"), (15, "Sol")]


def misiones_del_dia(entradas, objetivo, cerrado):
    kcal = sum(e["kcal"] for e in entradas)
    prot = sum(e["proteina"] for e in entradas)
    comidas = len({e["comida"] for e in entradas})
    verdes = sum(1 for e in entradas if e["grupo"] in ("fruta", "verdura") and e["gramos"] >= 60)
    progreso = {
        "primer": (min(len(entradas), 1), 1),
        "comidas": (min(comidas, 3), 3),
        "verde": (min(verdes, 2), 2),
        "proteina": (min(redondear(prot), objetivo["proteina"]), objetivo["proteina"]),
    }
    en_rango = 0.9 * objetivo["kcal"] <= kcal <= 1.1 * objetivo["kcal"]
    salida = []
    for clave, (nombre, texto, xp) in MISIONES.items():
        if clave == "rango":
            hecha, p = cerrado and en_rango, None
        else:
            p = progreso[clave]
            hecha = p[0] >= p[1]
        salida.append({"clave": clave, "nombre": nombre, "texto": texto, "xp": xp,
                       "hecha": hecha, "progreso": p})
    return salida


def xp_para_nivel(n):
    """Experiencia total necesaria para estar en el nivel n."""
    return 50 * n * (n - 1)


def estado(xp):
    nivel = 1
    while xp >= xp_para_nivel(nivel + 1):
        nivel += 1
    etapa = max(i for i, (n, _) in enumerate(ETAPAS) if nivel >= n)
    siguiente = ETAPAS[etapa + 1] if etapa + 1 < len(ETAPAS) else None
    base = xp_para_nivel(nivel)
    return {"xp": xp, "nivel": nivel, "xp_nivel": xp - base,
            "xp_siguiente": xp_para_nivel(nivel + 1) - base,
            "etapa": etapa, "nombre_etapa": ETAPAS[etapa][1],
            "proxima_etapa": {"nivel": siguiente[0], "nombre": siguiente[1]} if siguiente else None}
