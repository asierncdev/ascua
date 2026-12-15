"""Cálculo del objetivo diario. Fórmula de Mifflin-St Jeor (1990), para adultos."""
from math import floor

ACTIVIDAD = {"sedentario": 1.2, "ligero": 1.375, "moderado": 1.55, "alto": 1.725}
AJUSTE = {"perder": 0.85, "mantener": 1.0, "ganar": 1.10}
PROTEINA_POR_KG = {"perder": 1.6, "mantener": 1.2, "ganar": 1.6}
MINIMO = {"hombre": 1500, "mujer": 1200, "otro": 1350}
CONSTANTE = {"hombre": 5, "mujer": -161, "otro": -78}  # «otro»: punto medio


# Gasto por kg y hora (MET, valores habituales del Compendium of Physical Activities).
EJERCICIOS = {
    "caminar": ("Caminar", 3.5), "correr": ("Correr", 9.8), "bici": ("Bicicleta", 7.5),
    "pesas": ("Pesas", 3.5), "natacion": ("Natación", 5.8), "futbol": ("Fútbol", 7.0),
    "baloncesto": ("Baloncesto", 6.5), "eliptica": ("Elíptica", 5.0), "baile": ("Baile", 5.0),
    "yoga": ("Yoga", 2.5), "otro": ("Otro", 4.0),
}


def redondear(x, d=0):
    """Los «,5» siempre hacia arriba (round() de Python los lleva al par más cercano)."""
    v = floor(x * 10**d + 0.5)
    return v / 10**d if d else v


def imc(peso, altura):
    return peso / (altura / 100) ** 2


def basal(genero, edad, altura, peso):
    return 10 * peso + 6.25 * altura - 5 * edad + CONSTANTE[genero]


def objetivo_diario(p: dict) -> dict:
    bmr = basal(p["genero"], p["edad"], p["altura"], p["peso"])
    gasto = bmr * ACTIVIDAD[p["actividad"]]
    meta, aviso = p["objetivo"], None
    indice = imc(p["peso"], p["altura"])

    if meta == "perder" and indice < 18.5:
        meta = "mantener"
        aviso = ("Tu peso ya es bajo para tu altura, así que el objetivo se calcula para "
                 "mantenerlo. Si quieres perder peso, consúltalo antes con tu médico.")

    # Nunca por debajo del gasto en reposo ni del mínimo general.
    suelo = max(bmr, MINIMO[p["genero"]])
    kcal = gasto * AJUSTE[meta]
    if kcal < suelo:
        kcal = suelo
        if meta == "perder":
            aviso = "Hemos subido el objetivo hasta el mínimo diario que la app considera prudente."

    # Con un peso alto, la proteína se calcula sobre el peso equivalente a un IMC de 25.
    peso_ref = min(p["peso"], 25 * (p["altura"] / 100) ** 2)
    prot = peso_ref * PROTEINA_POR_KG[meta]
    kcal = redondear(kcal / 10) * 10
    grasa = kcal * 0.30 / 9
    hidratos = (kcal - prot * 4 - grasa * 9) / 4
    return {"kcal": kcal, "proteina": redondear(prot), "hidratos": redondear(max(hidratos, 0)),
            "grasa": redondear(grasa), "gasto": redondear(gasto), "aviso": aviso}


def gasto_ejercicio(tipo, minutos, peso):
    return redondear(EJERCICIOS[tipo][1] * peso * minutos / 60)
