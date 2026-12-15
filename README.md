# Ascua

Diario de calorías con una mascota de fuego que crece cuando apuntas lo que comes.
Es una web instalable (PWA) con un servidor pequeño en Python. Pensada para una sola persona.

## Arrancarla

Con Docker:

    docker compose up -d --build

Sin Docker, en Windows (PowerShell, con Python 3.11 o posterior):

    py -m venv .venv
    .venv\Scripts\python -m pip install -r requirements.txt
    .venv\Scripts\python -m uvicorn app.main:app

En Linux:

    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt
    .venv/bin/uvicorn app.main:app

Abre http://localhost:8000.

**No la publiques en internet todavía:** aún no pide contraseña. Por eso solo
responde en el propio ordenador.

## Estado

- [x] Perfil y objetivo diario
- [x] Diario de comidas, con catálogo y alimentos propios
- [x] Mascota, niveles y misiones
- [x] Peso, agua, ejercicio y pantalla de progreso
- [x] Escáner con la cámara (IA) y código de barras
- [ ] Recetas según lo que queda del día
- [ ] Contraseña, HTTPS e instalación en los móviles

## Cómo está hecha

| Archivo | Qué hace |
|---|---|
| `app/nutrition.py` | Objetivo diario (Mifflin-St Jeor) y sus mínimos de seguridad |
| `app/game.py` | Misiones, experiencia y etapas de la mascota |
| `app/foods.py` | Catálogo inicial, con valores orientativos |
| `app/db.py` | Base de datos SQLite, en `data/ascua.db` |
| `app/main.py` | API |
| `static/` | Interfaz, sin paso de compilación |

Dos reglas que conviene mantener: ninguna misión premia comer menos y la mascota
nunca enferma ni muere. La experiencia se calcula a partir del diario, no se guarda.

## Versión de móvil, sin servidor

La carpeta `docs/` es la app completa para el móvil: GitHub Pages la publica y los
datos se quedan en el teléfono. No se sincroniza entre dispositivos.

`python demo/construir.py` regenera `docs/` y la demo a partir de `static/` y `app/`:
ejecútalo después de cada cambio. Las reglas están repetidas en `demo/motor.js`; si
cambias las del servidor, cámbialas también ahí. Una prueba comprueba que coinciden.

## Escáner

- **Foto del plato:** `static/ia.js` llama a [Groq](https://console.groq.com) (plan gratuito, modelo
  Qwen 3.8 27B) desde el propio móvil, con la clave de cada uno. La clave se guarda en ese navegador y no entra en el repo ni en las
  copias. Otra web publicada en el mismo dominio `github.io` podría leerla: usa una clave
  solo para Ascua. El modelo está en fase de prueba en Groq; si lo retiran, se cambia en `MODELO`.
- **Código de barras:** se lee en el móvil con [zxing-wasm](https://github.com/Sec-ant/zxing-wasm)
  (MIT) y los datos son de [Open Food Facts](https://world.openfoodfacts.org) (licencia ODbL).

## Pruebas

    pip install -r requirements-dev.txt
    python -m pytest
