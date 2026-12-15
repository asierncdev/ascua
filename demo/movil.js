// Versión de móvil: los datos viven en el propio teléfono.
const motor = crearMotor(CONSTANTES,
  () => { try { return JSON.parse(localStorage.getItem("ascua")); } catch { return null; } },
  s => {
    try { localStorage.setItem("ascua", JSON.stringify(s)); }
    catch { throw new Error("El móvil no ha dejado guardar los datos. Comprueba que no estás en modo privado."); }
  });
globalThis.ASCUA_API = motor.api;
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
