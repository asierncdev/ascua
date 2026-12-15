const motor = crearMotor(CONSTANTES,
  () => { try { return JSON.parse(localStorage.getItem("ascua-demo")); } catch { return null; } },
  s => { try { localStorage.setItem("ascua-demo", JSON.stringify(s)); } catch {} });
globalThis.ASCUA_API = motor.api;
globalThis.ASCUA_INICIO = async hoy => {
  let visto; try { visto = localStorage.getItem("ascua-demo"); } catch {}
  if (visto || !motor.vacia()) return;
  await motor.api("perfil?hoy=" + hoy, "PUT", { genero: "hombre", edad: 25, altura: 175, peso: 72, actividad: "ligero", objetivo: "mantener" });
  const ayer = new Date(hoy + "T12:00"); ayer.setDate(ayer.getDate() - 1);
  const d1 = `${ayer.getFullYear()}-${String(ayer.getMonth() + 1).padStart(2, "0")}-${String(ayer.getDate()).padStart(2, "0")}`;
  const come = async (dia, comida, nombre, gramos) => {
    const a = CONSTANTES.foods.find(f => f.nombre === nombre);
    await motor.api("entradas", "POST", { dia, comida, alimento_id: a.id, gramos });
  };
  for (const x of [["desayuno", "Pan integral", 80], ["desayuno", "Aceite de oliva", 15], ["desayuno", "Leche semidesnatada", 250], ["comida", "Pasta cocida", 300], ["comida", "Pechuga de pollo a la plancha", 160], ["comida", "Tomate", 150], ["picoteo", "Plátano", 120], ["picoteo", "Nueces", 35], ["cena", "Tortilla de patatas", 250], ["cena", "Ensalada mixta sin aliñar", 200], ["cena", "Aceite de oliva", 15]]) await come(d1, ...x);
  for (const x of [["desayuno", "Copos de avena en crudo", 60], ["desayuno", "Leche semidesnatada", 250], ["desayuno", "Plátano", 120], ["comida", "Lentejas cocidas", 300]]) await come(hoy, ...x);
};
