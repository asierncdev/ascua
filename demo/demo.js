const motor = crearMotor(CONSTANTES,
  () => { try { return JSON.parse(localStorage.getItem("ascua-demo")); } catch { return null; } },
  s => { try { localStorage.setItem("ascua-demo", JSON.stringify(s)); } catch {} });
globalThis.ASCUA_API = motor.api;
globalThis.ASCUA_SIN_ESCANER = true;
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
  const atras = k => { const x = new Date(hoy + "T12:00"); x.setDate(x.getDate() - k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  for (const [k, pan, pasta] of [[2, 80, 340], [3, 120, 380], [5, 60, 300], [6, 100, 420]]) {
    for (const x of [["desayuno", "Pan integral", pan], ["desayuno", "Yogur natural", 125], ["comida", "Pasta cocida", pasta], ["comida", "Atún en aceite escurrido", 104], ["cena", "Tortilla de patatas", 280], ["cena", "Manzana", 180]]) await come(atras(k), ...x);
  }
  for (const [k, ml] of [[6, 1250], [5, 1500], [3, 1000], [2, 1750], [1, 1500], [0, 750]]) await motor.api("agua", "PUT", { dia: atras(k), ml });
  for (const [k, tipo, minutos] of [[6, "caminar", 45], [4, "pesas", 50], [1, "correr", 30]]) await motor.api("ejercicios", "POST", { dia: atras(k), tipo, minutos });
  for (const [k, peso] of [[35, 73.4], [28, 73], [21, 72.6], [14, 72.8], [7, 72.2]]) await motor.api("peso?hoy=" + hoy, "PUT", { dia: atras(k), peso });
  for (const x of [["desayuno", "Copos de avena en crudo", 60], ["desayuno", "Leche semidesnatada", 250], ["desayuno", "Plátano", 120], ["comida", "Lentejas cocidas", 300]]) await come(hoy, ...x);
};
