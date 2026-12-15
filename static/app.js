import { dibujar } from "./mascota.js";
import { ENCAJES, analizarFoto, borrarClave, buscarProducto, codigoValido, guardarClave, leerClave, leerCodigo, reducir } from "./ia.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n = (x, d = 0) => Number(x).toLocaleString("es-ES", { maximumFractionDigits: d, useGrouping: "always" });
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoy = () => iso(new Date());
const COMIDAS = { desayuno: "Desayuno", comida: "Comida", cena: "Cena", picoteo: "Picoteo" };
const EJERCICIOS = { caminar: "Caminar", correr: "Correr", bici: "Bicicleta", pesas: "Pesas", natacion: "Natación", futbol: "Fútbol", baloncesto: "Baloncesto", eliptica: "Elíptica", baile: "Baile", yoga: "Yoga", otro: "Otro" };
const ahora = () => new Date().toTimeString().slice(0, 5);
const corto = (d, o = { weekday: "short", day: "numeric", month: "short" }) => new Date(d + "T12:00").toLocaleDateString("es-ES", o);
const vista = $("#vista"), hoja = $("#hoja"), barra = $("#barra");
let dia = hoy(), ultimoHoy = dia, pantalla = "hoy", rango = 7, datos = null, parar = () => {}, turno = 0;

async function api(ruta, metodo = "GET", cuerpo) {
  if (globalThis.ASCUA_API) return globalThis.ASCUA_API(ruta, metodo, cuerpo); // demo sin servidor
  let r;
  try {
    r = await fetch("/api/" + ruta, { method: metodo, headers: { "Content-Type": "application/json" }, body: cuerpo && JSON.stringify(cuerpo) });
  } catch { throw new Error("No hay conexión con el servidor. Comprueba que está encendido."); }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === "string" ? j.detail : j.detail?.[0]?.msg.replace("Value error, ", "") || "El servidor ha fallado. Inténtalo otra vez.");
  return j;
}

let reloj;
function avisar(t) {
  const a = $("#aviso"); a.textContent = t; a.classList.add("ver");
  clearTimeout(reloj); reloj = setTimeout(() => a.classList.remove("ver"), 3500);
}

const medidor = (v, max) => `<div class="medidor"><i style="width:${max ? Math.min(100, v / max * 100) : 0}%"></i></div>`;

function nombreDia() {
  const d = new Date(dia + "T12:00"), dif = Math.round((new Date(hoy() + "T12:00") - d) / 864e5);
  return dif === 0 ? "Hoy" : dif === 1 ? "Ayer" : d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
}

async function cargar() {
  const mio = ++turno;
  try {
    const nuevo = await api(`estado?dia=${dia}&hoy=${hoy()}`);
    if (mio !== turno) return;
    const antes = datos; datos = nuevo;
    if (antes?.perfil && datos.perfil) {
      const a = antes.juego, b = datos.juego;
      if (b.etapa > a.etapa) avisar(`¡Tu mascota ha evolucionado a ${b.nombre_etapa}!`);
      else if (b.nivel > a.nivel) avisar(`Subes al nivel ${b.nivel}`);
      else if (b.xp > a.xp) avisar(`+${b.xp - a.xp} de experiencia`);
    }
    pintar();
  } catch (e) {
    if (mio !== turno) return;
    if (datos) return avisar(e.message);
    vista.innerHTML = `<section><h2>No se puede abrir la cocina</h2><p>${esc(e.message)}</p><button class="principal" id="otra">Volver a intentar</button></section>`;
    $("#otra").onclick = cargar;
  }
}

function pintar() {
  parar(); parar = () => {};
  const nuevo = !datos.perfil;
  barra.hidden = nuevo;
  if (nuevo || pantalla === "perfil") pintarPerfil(nuevo); else if (pantalla === "progreso") pintarProgreso(); else pintarHoy();
  barra.querySelectorAll("[data-ir]").forEach(b => b.dataset.ir === pantalla ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  globalThis.ASCUA_TRAS_PINTAR?.();
}

function pintarHoy() {
  const { juego: j, total: t, objetivo: o, entradas, misiones } = datos;
  const quedan = o.kcal - t.kcal, esHoy = dia === hoy();
  const titular = quedan >= 0
    ? `<b>${n(quedan)} kcal</b>${esHoy ? "te quedan para llegar a tu objetivo" : "faltaron para llegar al objetivo"}`
    : `<b>${n(-quedan)} kcal</b>por encima del objetivo. Un día suelto no cambia nada.`;
  vista.innerHTML = `
  <div class="cocina">
    <div class="dia"><button id="antes" aria-label="Día anterior">&lt;</button><h1>${esc(nombreDia())}</h1><button id="despues" aria-label="Día siguiente" ${esHoy ? "disabled" : ""}>&gt;</button></div>
    <canvas class="horno" role="img" aria-label="Tu mascota, en la etapa ${esc(j.nombre_etapa)}${entradas.length ? "" : ", dormida"}"></canvas>
    <div class="placa"><strong>${esc(j.nombre_etapa)}, nivel ${j.nivel}</strong><span>${n(j.xp_nivel)} de ${n(j.xp_siguiente)} de experiencia</span>${medidor(j.xp_nivel, j.xp_siguiente)}
    ${j.proxima_etapa ? `<span class="etapa">Evoluciona a ${esc(j.proxima_etapa.nombre)} en el nivel ${j.proxima_etapa.nivel}</span>` : ""}</div>
  </div>
  <section class="energia">
    <p class="queda">${titular}</p>
    ${medidor(t.kcal, o.kcal)}
    <p class="nota">${n(t.kcal)} de ${n(o.kcal)} kcal</p>
    <div class="macros">${[["proteina", "Proteína"], ["hidratos", "Hidratos"], ["grasa", "Grasa"]].map(([k, l]) =>
      `<div><b>${l}</b><span class="nota">${n(t[k])} de ${n(o[k])} g</span>${medidor(t[k], o[k])}</div>`).join("")}</div>
  </section>
  <section><h2>Comidas</h2>${Object.entries(COMIDAS).map(([k, l]) => {
    const es = entradas.filter(e => e.comida === k);
    return `<div class="toma"><header><h3>${l}</h3>${es.length ? `<small>${n(es.reduce((s, e) => s + e.kcal, 0))} kcal</small>` : ""}<button class="mas" data-apuntar="${k}" aria-label="Apuntar en ${l.toLowerCase()}">+</button></header>
    <ul>${es.map(e => `<li><span>${esc(e.nombre)} <small>${n(e.gramos)} g${e.hora ? `, ${esc(e.hora)}` : ""}</small></span><span>${n(e.kcal)}</span><button class="quitar" data-quitar="${e.id}" aria-label="Quitar ${esc(e.nombre)}">×</button></li>`).join("")}</ul></div>`;
  }).join("")}</section>
  <section><h2>Agua</h2><div class="agua"><p><b>${n(datos.agua)} ml</b></p>
    <button class="mas" data-agua="-250" aria-label="Quitar 250 ml" ${datos.agua ? "" : "disabled"}>-</button><button class="secundario" data-agua="250">+ 1 vaso (250 ml)</button></div></section>
  <section><h2>Ejercicio</h2><div class="toma"><ul>${datos.ejercicios.map(e => `<li><span>${esc(EJERCICIOS[e.tipo] || e.tipo)} <small>${n(e.minutos)} min${e.hora ? `, ${esc(e.hora)}` : ""}</small></span><span>${n(e.kcal)} kcal</span><button class="quitar" data-quitar-ejercicio="${e.id}" aria-label="Quitar ${esc(EJERCICIOS[e.tipo] || e.tipo)}">×</button></li>`).join("")}</ul>
    <button class="secundario" id="ejercicio">Apuntar ejercicio</button>
    ${datos.ejercicios.length ? `<p class="nota" style="margin-top:.5rem">Gasto aproximado. No cambia tu objetivo, porque tu nivel de actividad ya lo tiene en cuenta.</p>` : ""}</div></section>
  <section><h2>Misiones del día</h2><ul>${misiones.map(m => `<li class="tarea ${m.hecha ? "hecha" : ""}"><span class="casilla" role="img" aria-label="${m.hecha ? "Conseguida" : "Pendiente"}"></span>
    <div><b>${esc(m.nombre)}</b><br><small>${esc(m.texto)}${m.progreso && !m.hecha ? ` (${n(m.progreso[0])} de ${n(m.progreso[1])}${m.clave === "proteina" ? " g" : ""})` : ""}${m.clave === "rango" && esHoy ? ". Se valora al terminar el día" : ""}</small></div><span class="xp">+${m.xp}</span></li>`).join("")}</ul></section>`;
  parar = dibujar($(".horno"), j.etapa, !entradas.length);
  const mover = x => { const d = new Date(dia + "T12:00"); d.setDate(d.getDate() + x); dia = iso(d); cargar(); };
  $("#antes").onclick = () => mover(-1);
  $("#despues").onclick = () => mover(1);
  const accion = f => async ev => { ev.currentTarget.disabled = true; try { await f(); } catch (e) { avisar(e.message); } cargar(); };
  vista.querySelectorAll("[data-agua]").forEach(b => b.onclick = accion(() => api("agua", "PUT", { dia, ml: Math.min(10000, Math.max(0, datos.agua + Number(b.dataset.agua))) })));
  vista.querySelectorAll("[data-quitar-ejercicio]").forEach(b => b.onclick = accion(() => api("ejercicios/" + b.dataset.quitarEjercicio, "DELETE")));
  $("#ejercicio").onclick = apuntarEjercicio;
  vista.querySelectorAll("[data-quitar]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await api("entradas/" + b.dataset.quitar, "DELETE"); } catch (e) { avisar(e.message); }
    cargar();
  });
}

const opciones = (nombre, ops, sel) => `<div class="opciones">${Object.entries(ops).map(([k, l]) =>
  `<label><input type="radio" name="${nombre}" value="${k}" required ${k === sel ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;

function pintarPerfil(nuevo) {
  const p = datos.perfil || {};
  vista.innerHTML = `
  ${nuevo ? `<div class="cocina"><canvas class="horno" role="img" aria-label="Una chispa en un horno"></canvas><div class="placa"><strong>Esta es tu chispa</strong><span class="etapa">Crece cuando apuntas lo que comes</span></div></div>` : ""}
  <section><h2>${nuevo ? "Cuéntale cómo eres" : "Tu perfil"}</h2>
  <p>Con esto se calcula cuántas calorías necesitas al día.</p>
  <form>
    <fieldset><legend>Género</legend>${opciones("genero", { hombre: "Hombre", mujer: "Mujer", otro: "Otro" }, p.genero)}</fieldset>
    <div class="campos">
      <div><label for="edad">Edad</label><input id="edad" name="edad" type="number" inputmode="numeric" min="18" max="100" required value="${p.edad ?? ""}"></div>
      <div><label for="altura">Altura (cm)</label><input id="altura" name="altura" type="number" inputmode="decimal" min="120" max="230" step="0.5" required value="${p.altura ?? ""}"></div>
      <div><label for="peso">Peso (kg)</label><input id="peso" name="peso" type="number" inputmode="decimal" min="30" max="300" step="0.1" required value="${p.peso ?? ""}"></div>
    </div>
    <label for="actividad">Actividad</label>
    <select id="actividad" name="actividad" required>${Object.entries({ "": "Elige una", sedentario: "Casi todo el día sentado", ligero: "Ejercicio 1 a 3 días por semana", moderado: "Ejercicio 3 a 5 días por semana", alto: "Ejercicio intenso 6 o 7 días" }).map(([k, l]) => `<option value="${k}" ${k === (p.actividad ?? "") ? "selected" : ""}>${l}</option>`).join("")}</select>
    <fieldset><legend>Objetivo</legend>${opciones("objetivo", { perder: "Perder peso", mantener: "Mantenerme", ganar: "Ganar masa" }, p.objetivo)}</fieldset>
    <p class="error" role="alert"></p>
    <button class="principal">${nuevo ? "Encender el horno" : "Guardar cambios"}</button>
  </form>
  ${nuevo ? "" : `<div class="consejo"><b>${n(datos.gasto)} kcal</b> es lo que gastas al día, aproximadamente.${datos.aviso ? ` ${esc(datos.aviso)}` : ""}</div>`}
  <p class="nota" style="margin-top:1rem">Es una estimación para adultos sanos. Si tienes una enfermedad, estás embarazada o has tenido problemas con la comida, consulta antes con un profesional.</p></section>`;
  if (!nuevo && !globalThis.ASCUA_SIN_ESCANER) {
    const c = leerClave();
    vista.insertAdjacentHTML("beforeend", `<section><h2>Escáner de fotos</h2><p>${c ? `Activado, con la clave que termina en ${esc(c.slice(-4))}.` : "Necesita una clave de la API de Claude. El código de barras funciona sin ella."}</p>
      <div class="escaner" style="margin-top:.75rem"><button class="secundario" id="poner-clave">${c ? "Cambiar la clave" : "Poner la clave"}</button>${c ? `<button class="secundario" id="borrar-clave">Borrar la clave</button>` : ""}</div></section>`);
    $("#poner-clave").onclick = () => pedirClave(() => { hoja.close(); pintar(); });
    if (c) $("#borrar-clave").onclick = () => { borrarClave(); pintar(); avisar("Clave borrada de este móvil"); };
  }
  if (nuevo) parar = dibujar($(".horno"), 0, false);
  $("form", vista).onsubmit = async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target)), b = $(".principal", ev.target);
    for (const k of ["edad", "altura", "peso"]) f[k] = Number(f[k]);
    b.disabled = true;
    try {
      const o = await api("perfil?hoy=" + hoy(), "PUT", f);
      pantalla = "hoy"; dia = hoy(); await cargar(); scrollTo(0, 0);
      avisar(`Objetivo: ${n(o.kcal)} kcal al día`);
    } catch (e) { $(".error", vista).textContent = e.message; b.disabled = false; }
  };
}

/* ---- Progreso ---- */
const media = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

// Barras por día. Al tocar una, se lee su valor debajo del título.
function barras(caja, dias, clave, leer, conMeta) {
  const w = caja.clientWidth, h = 150, base = h - 20, hueco = w / dias.length, ancho = Math.min(24, Math.max(3, hueco - (dias.length > 10 ? 2 : 8)));
  const max = Math.max(1, ...dias.map(d => d[clave] || 0), ...(conMeta ? dias.map(d => d.objetivo || 0) : [])) * 1.05;
  const x = i => hueco * (i + .5), y = v => base - v / max * (base - 4), cada = dias.length > 10 ? 7 : 1;
  caja.innerHTML = `<p class="lectura" aria-live="polite"></p><svg width="${w}" height="${h}" aria-hidden="true">
    <path d="M0 ${base + .5}H${w}" stroke="#B9C6E6"/>
    ${dias.map((d, i) => { const v = d[clave] || 0, t = y(v), r = Math.min(4, ancho / 2, base - t);
      return v ? `<path class="barra" data-i="${i}" d="M${x(i) - ancho / 2} ${base}V${t + r}q0 ${-r} ${r} ${-r}h${ancho - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>` : ""; }).join("")}
    ${conMeta ? dias.map((d, i) => d.objetivo ? `<path class="meta" d="M${x(i) - hueco / 2} ${y(d.objetivo)}h${hueco}"/>` : "").join("") : ""}
    ${dias.map((d, i) => (dias.length - 1 - i) % cada ? "" : `<text x="${Math.min(w - 12, Math.max(12, x(i)))}" y="${h - 3}">${cada === 1 ? corto(d.dia, { weekday: "short" }) : corto(d.dia, { day: "numeric", month: "numeric" })}</text>`).join("")}
    ${dias.map((d, i) => `<rect data-i="${i}" x="${hueco * i}" width="${hueco}" height="${h}" fill="transparent"/>`).join("")}</svg>`;
  const ver = i => {
    $(".lectura", caja).textContent = `${corto(dias[i].dia)}: ${leer(dias[i])}`;
    caja.querySelectorAll(".barra").forEach(b => b.classList.toggle("elegida", Number(b.dataset.i) === i));
  };
  const tocar = e => { const r = e.target.closest("rect"); if (r) ver(Number(r.dataset.i)); };
  caja.onpointermove = tocar; caja.onpointerdown = tocar;
  ver(dias.length - 1);
}

function lineaPeso(caja, pesos) {
  const w = caja.clientWidth, h = 160, t = p => new Date(p.dia + "T12:00").getTime();
  const vs = pesos.map(p => p.peso), min = Math.min(...vs) - 1, max = Math.max(...vs) + 1, t0 = t(pesos[0]), t1 = t(pesos.at(-1));
  const x = p => 10 + (t1 === t0 ? .5 : (t(p) - t0) / (t1 - t0)) * (w - 20), y = v => 8 + (max - v) / (max - min) * (h - 36);
  caja.innerHTML = `<p class="lectura" aria-live="polite"></p><svg width="${w}" height="${h}" aria-hidden="true">
    <path d="M0 ${h - 19.5}H${w}" stroke="#B9C6E6"/>
    <path class="linea" d="${pesos.map((p, i) => `${i ? "L" : "M"}${x(p)} ${y(p.peso)}`).join("")}"/>
    ${pesos.map((p, i) => `<circle data-i="${i}" cx="${x(p)}" cy="${y(p.peso)}" r="${pesos.length > 40 ? 2.5 : 4}"/>`).join("")}
    <text class="izq" x="0" y="${h - 3}">${corto(pesos[0].dia, { day: "numeric", month: "short" })}</text>${pesos.length > 1 ? `<text class="der" x="${w}" y="${h - 3}">${corto(pesos.at(-1).dia, { day: "numeric", month: "short" })}</text>` : ""}</svg>`;
  const ver = i => {
    $(".lectura", caja).textContent = `${corto(pesos[i].dia)}: ${n(pesos[i].peso, 1)} kg`;
    caja.querySelectorAll("circle").forEach((c, k) => c.classList.toggle("elegida", k === i));
  };
  caja.onpointermove = caja.onpointerdown = e => {
    const px = e.clientX - caja.getBoundingClientRect().left;
    ver(pesos.reduce((m, p, i) => Math.abs(x(p) - px) < Math.abs(x(pesos[m]) - px) ? i : m, 0));
  };
  ver(pesos.length - 1);
}

async function pintarProgreso() {
  const mio = turno;
  let p;
  try { p = await api(`progreso?hasta=${hoy()}&dias=${rango}`); } catch (e) { return avisar(e.message); }
  if (mio !== turno || pantalla !== "progreso") return;
  const { dias, pesos } = p, cerrados = dias.filter(d => d.kcal !== null && d.dia < hoy()), conAgua = dias.filter(d => d.agua);
  const dato = (v, l) => `<div><b>${v}</b><span class="nota">${l}</span></div>`, kcal = media(cerrados.map(d => d.kcal)), prot = media(cerrados.map(d => d.proteina)), agua = media(conAgua.map(d => d.agua));
  const cambio = pesos.length > 1 ? pesos.at(-1).peso - pesos[0].peso : 0;
  vista.innerHTML = `<section><h2>Progreso</h2>${opciones("rango", { 7: "7 días", 30: "30 días" }, String(rango))}
    <div class="datos">${dato(kcal === null ? "Sin datos" : n(kcal) + " kcal", "de media al día")}${dato(prot === null ? "Sin datos" : n(prot) + " g", "de proteína al día")}${dato(agua === null ? "Sin datos" : n(agua) + " ml", "de agua al día")}${dato(n(dias.reduce((s, d) => s + d.minutos, 0)) + " min", "de ejercicio en total")}</div>
    <p class="nota">Las medias cuentan solo los días apuntados. Hoy no entra en las de comida hasta que termine.</p></section>
  <section><h2>Peso</h2><div id="g-peso" class="grafica"></div>
    ${pesos.length > 1 ? `<p class="nota">${cambio ? `${cambio > 0 ? "+" : "−"}${n(Math.abs(cambio), 1)} kg` : "Sin cambios"} desde el ${corto(pesos[0].dia, { day: "numeric", month: "long" })}. Es normal que varíe uno o dos kilos de un día a otro.</p>` : `<p class="nota">Apunta tu peso de vez en cuando y aquí verás cómo cambia.</p>`}
    <button class="secundario" id="apuntar-peso">Apuntar peso</button></section>
  <section><h2>Calorías</h2><div id="g-kcal" class="grafica"></div><p class="nota">La línea discontinua es tu objetivo de cada día.</p></section>
  <section><h2>Agua</h2><div id="g-agua" class="grafica"></div></section>
  <section><h2>Ejercicio</h2><div id="g-ejercicio" class="grafica"></div></section>
  <section><details><summary>Ver los datos en una tabla</summary><div class="tabla"><table><thead><tr><th>Día</th><th>kcal</th><th>Objetivo</th><th>Agua (ml)</th><th>Ejerc. (min)</th></tr></thead><tbody>${[...dias].reverse().map(d =>
    `<tr><td>${corto(d.dia, { day: "numeric", month: "short" })}</td><td>${d.kcal === null ? "" : n(d.kcal)}</td><td>${d.objetivo ? n(d.objetivo) : ""}</td><td>${d.agua ? n(d.agua) : ""}</td><td>${d.minutos || ""}</td></tr>`).join("")}</tbody></table></div></details>
    <details><summary>Ver o borrar pesos</summary><div class="toma"><ul>${[...pesos].reverse().map(x => `<li><span>${corto(x.dia, { day: "numeric", month: "long", year: "numeric" })}</span><span>${n(x.peso, 1)} kg</span><button class="quitar" data-quitar-peso="${esc(x.dia)}" aria-label="Quitar el peso del ${corto(x.dia)}" ${pesos.length < 2 ? "disabled" : ""}>×</button></li>`).join("")}</ul></div></details></section>`;
  const graficas = () => {
    if (!$("#g-peso")) return;
    lineaPeso($("#g-peso"), pesos);
    barras($("#g-kcal"), dias, "kcal", d => d.kcal === null ? "sin apuntar" : `${n(d.kcal)} kcal${d.objetivo ? ` de ${n(d.objetivo)}` : ""}`, true);
    barras($("#g-agua"), dias, "agua", d => `${n(d.agua)} ml`);
    barras($("#g-ejercicio"), dias, "minutos", d => `${n(d.minutos)} min`);
  };
  graficas(); addEventListener("resize", graficas); parar = () => removeEventListener("resize", graficas);
  vista.querySelectorAll("[name=rango]").forEach(r => r.onchange = () => { rango = Number(r.value); pintar(); });
  $("#apuntar-peso").onclick = apuntarPeso;
  vista.querySelectorAll("[data-quitar-peso]").forEach(b => b.onclick = async () => {
    try { await api(`peso/${b.dataset.quitarPeso}?hoy=${hoy()}`, "DELETE"); } catch (e) { avisar(e.message); }
    cargar();
  });
}

function formulario(titulo, cuerpo, boton, enviar) {
  hoja.innerHTML = `<div class="hoja">${cabeza(titulo)}<form>${cuerpo}<p class="error" role="alert"></p><button class="principal">${boton}</button></form></div>`;
  $("form", hoja).onsubmit = async ev => {
    ev.preventDefault();
    const b = $(".principal", hoja); b.disabled = true;
    try { await enviar(Object.fromEntries(new FormData(ev.target))); hoja.close(); cargar(); }
    catch (e) { $(".error", hoja).textContent = e.message; b.disabled = false; }
  };
  if (!hoja.open) hoja.showModal();
  hoja.scrollTop = 0;
}

function apuntarPeso() {
  formulario("Apuntar peso", `<label for="kg">Peso (kg)</label><input id="kg" name="peso" type="number" inputmode="decimal" min="30" max="300" step="0.1" required value="${datos.perfil.peso}">
    <label for="cuando">Día</label><input id="cuando" name="dia" type="date" max="${hoy()}" required value="${hoy()}">
    <p class="nota" style="margin-top:1rem">Si es tu peso más reciente, también actualiza tu perfil y tu objetivo desde hoy.</p>`, "Guardar peso",
    f => api("peso?hoy=" + hoy(), "PUT", { dia: f.dia, peso: Number(f.peso) }));
}

const campoHora = () => `<label for="hora">Hora (opcional)</label><input id="hora" name="hora" type="time" value="${dia === hoy() ? ahora() : ""}">`;
function apuntarEjercicio() {
  formulario("Apuntar ejercicio", `<label for="tipo">Actividad</label><select id="tipo" name="tipo">${Object.entries(EJERCICIOS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
    <div class="campos"><div><label for="minutos">Minutos</label><input id="minutos" name="minutos" type="number" inputmode="numeric" min="1" max="600" required value="30"></div><div>${campoHora()}</div></div>`, "Apuntar",
    f => api("ejercicios", "POST", { dia, tipo: f.tipo, minutos: Number(f.minutos), hora: f.hora || null }));
}

/* ---- Apuntar ---- */
const cabeza = t => `<div class="cabeza"><h2>${t}</h2><button type="button" class="secundario" data-cerrar>Cerrar</button></div>`;
function comidaPorHora() { const h = new Date().getHours(); return h < 12 ? "desayuno" : h < 17 ? "comida" : h < 20 ? "picoteo" : "cena"; }

function buscar(comida) {
  hoja.innerHTML = `<div class="hoja">${cabeza("¿Qué has comido?")}
    <div class="escaner"><button class="principal" id="foto">Foto del plato</button><button class="principal" id="codigo">Código de barras</button></div>
    <label for="q">O busca un alimento</label><input id="q" type="search" autocomplete="off" placeholder="Pollo, manzana, arroz">
    <ul class="lista"></ul><button class="secundario" id="crear">Crear un alimento con su etiqueta</button></div>`;
  let v = 0;
  const q = $("#q"), lista = $(".lista", hoja);
  const ir = async () => {
    const mio = ++v;
    try {
      const r = await api("alimentos?q=" + encodeURIComponent(q.value));
      if (mio !== v) return;
      lista.innerHTML = r.map((a, i) => `<li><button data-i="${i}"><span>${esc(a.nombre)}</span><small>${n(a.kcal * a.racion_g / 100)} kcal, ${esc(a.racion)}</small></button></li>`).join("")
        || `<li class="consejo">No está en la lista. Puedes crearlo con los datos de su etiqueta.</li>`;
      lista.onclick = e => { const b = e.target.closest("[data-i]"); if (b) cantidad(r[b.dataset.i], comida); };
    } catch (e) { if (mio === v) lista.innerHTML = `<li class="error">${esc(e.message)}</li>`; }
  };
  q.oninput = ir; ir();
  $("#crear").onclick = () => crear(comida, q.value);
  $("#foto").onclick = () => escanearPlato(comida);
  $("#codigo").onclick = () => escanearCodigo(comida);
  if (!hoja.open) hoja.showModal();
  hoja.scrollTop = 0;
}

function cantidad(a, comida, extra = "") {
  const r = a.racion_g;
  hoja.innerHTML = `<div class="hoja">${cabeza(esc(a.nombre))}${extra}<form>
    <label for="g">Cantidad en gramos</label><input id="g" type="number" inputmode="decimal" min="1" max="3000" step="any" required value="${r}">
    <div class="fichas">${[.5, 1, 1.5, 2].map(x => `<button type="button" class="secundario" data-g="${Math.round(r * x)}">${x === 1 ? esc(a.racion) : "× " + n(x, 1)}</button>`).join("")}</div>
    <p class="valor"></p><p class="nota" id="m"></p>
    <fieldset><legend>¿Cuándo?</legend>${opciones("comida", COMIDAS, comida || comidaPorHora())}</fieldset>
    ${campoHora()}
    <p class="error" role="alert"></p><button class="principal">Apuntar</button></form>
    <p class="nota" style="margin-top:1rem">${!a.id ? "Datos de Open Food Facts, una base de datos abierta que rellenan voluntarios. Si algo no cuadra, manda la etiqueta." : a.propio ? "Valores de la etiqueta." : "Valores medios orientativos. La marca y la receta los cambian."}</p></div>`;
  const g = $("#g");
  const ver = () => {
    const f = (Number(g.value) || 0) / 100;
    $(".valor", hoja).textContent = n(a.kcal * f) + " kcal";
    $("#m").textContent = `${n(a.proteina * f, 1)} g de proteína, ${n(a.hidratos * f, 1)} g de hidratos, ${n(a.grasa * f, 1)} g de grasa`;
  };
  g.oninput = ver; ver();
  hoja.querySelectorAll("[data-g]").forEach(b => b.onclick = () => { g.value = b.dataset.g; ver(); });
  $("form", hoja).onsubmit = async ev => {
    ev.preventDefault();
    const b = $(".principal", hoja); b.disabled = true;
    try {
      if (!a.id) a = await asegurarAlimento(a);
      await api("entradas", "POST", { dia, comida: new FormData(ev.target).get("comida"), alimento_id: a.id, gramos: Number(g.value), hora: new FormData(ev.target).get("hora") || null });
      hoja.close(); pantalla = "hoy"; cargar();
    } catch (e) { $(".error", hoja).textContent = e.message; b.disabled = false; }
  };
  hoja.scrollTop = 0;
}

/* ---- Escáner ---- */
let escaneo = 0, cortar = null;
hoja.addEventListener("close", () => { escaneo++; cortar?.abort(); cortar = null; });
const sinEscaner = () => globalThis.ASCUA_SIN_ESCANER && (avisar("El escáner funciona en la app, no en esta demo"), true);
const queda = () => Math.round(datos.objetivo.kcal - datos.total.kcal);
const parte = kcal => queda() > 0 ? `${n(kcal)} kcal de las ${n(queda())} que ${dia === hoy() ? "te quedan hoy" : "quedaban ese día"}` : `${n(kcal)} kcal`;

async function asegurarAlimento(a) {
  const igual = (await api("alimentos?q=" + encodeURIComponent(a.nombre.slice(0, 80)))).find(x => x.nombre.toLowerCase() === a.nombre.toLowerCase());
  return igual || api("alimentos", "POST", { nombre: a.nombre, kcal: a.kcal, proteina: a.proteina, hidratos: a.hidratos, grasa: a.grasa, racion_g: a.racion_g });
}

function pedirClave(despues) {
  hoja.innerHTML = `<div class="hoja">${cabeza("Activa el escáner")}
    <p>Para reconocer la comida de una foto hace falta una clave de la API de Claude. Se paga por uso, aparte de cualquier suscripción.</p>
    <ol class="pasos"><li>Entra en <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a> y añade algo de saldo.</li><li>Pon un límite de gasto mensual.</li><li>Crea una clave solo para Ascua y pégala aquí.</li></ol>
    <form><label for="clave">Clave</label><input id="clave" name="clave" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-" required>
    <p class="nota" style="margin-top:.5rem">Se guarda solo en este móvil y no entra en las copias. No la compartas con nadie.</p>
    <p class="error" role="alert"></p><button class="principal">Guardar clave</button></form></div>`;
  $("form", hoja).onsubmit = async ev => {
    ev.preventDefault();
    const b = $("form .principal", hoja), mio = escaneo; b.disabled = true; b.textContent = "Comprobando la clave";
    try { await guardarClave($("#clave").value); if (mio === escaneo) { avisar("Clave guardada"); despues(); } }
    catch (e) { if (mio === escaneo) { $(".error", hoja).textContent = e.message; b.disabled = false; b.textContent = "Guardar clave"; } }
  };
  if (!hoja.open) hoja.showModal();
  hoja.scrollTop = 0;
}

const botonesFoto = `<div class="escaner"><label class="principal" for="camara">Hacer foto</label><label class="secundario" for="galeria">Elegir de la galería</label></div>
  <input class="oculto" id="camara" type="file" accept="image/*" capture="environment"><input class="oculto" id="galeria" type="file" accept="image/*">`;
const alElegir = f => hoja.querySelectorAll("[type=file]").forEach(i => i.onchange = () => { const a = i.files[0]; i.value = ""; if (a) f(a); });

function escanearPlato(comida) {
  if (sinEscaner()) return;
  if (!leerClave()) return pedirClave(() => escanearPlato(comida));
  hoja.innerHTML = `<div class="hoja">${cabeza("Foto del plato")}<p>Haz la foto desde arriba, con el plato entero y un cubierto al lado para calcular el tamaño.</p>${botonesFoto}<div id="previa"></div><p class="error" role="alert"></p></div>`;
  hoja.scrollTop = 0;
  alElegir(async archivo => {
    const mio = escaneo;
    $(".error", hoja).textContent = "";
    let lienzo;
    try { lienzo = await reducir(archivo, 1280); } catch (e) { if (mio === escaneo) $(".error", hoja).textContent = e.message; return; }
    if (mio !== escaneo) return;
    $("#previa").innerHTML = `<img class="foto" alt="Tu foto" src="${lienzo.toDataURL("image/jpeg", .7)}"><form><label for="nota">¿Algo que la foto no muestre? (opcional)</label><input id="nota" maxlength="200" autocomplete="off" placeholder="Dos cucharadas de aceite"><button class="principal">Analizar foto</button></form>
      <p class="nota" style="margin-top:.75rem">La foto se envía a Claude para analizarla. Ascua no la guarda.</p>`;
    $("#previa form").onsubmit = async ev => {
      ev.preventDefault();
      const b = $("#previa .principal"), yo = ++escaneo; b.disabled = true; b.textContent = "Analizando, tarda unos segundos"; $(".error", hoja).textContent = ""; $("#otra-clave")?.remove();
      const corte = cortar = new AbortController(), limite = setTimeout(() => corte.abort(), 90000), o = datos.objetivo, t = datos.total;
      const meta = { perder: "perder peso", mantener: "mantener el peso", ganar: "ganar masa muscular" }[datos.perfil.objetivo];
      try {
        const r = await analizarFoto(lienzo, $("#nota").value.trim(), `Objetivo: ${meta}. Objetivo del día: ${o.kcal} kcal y ${o.proteina} g de proteína. Lleva ya ${Math.round(t.kcal)} kcal y ${Math.round(t.proteina)} g de proteína.`, corte.signal);
        if (yo === escaneo) resultado(r, comida);
      } catch (e) {
        if (yo !== escaneo) return;
        $(".error", hoja).textContent = e.name === "AbortError" ? "Ha tardado demasiado. Vuelve a intentarlo." : e.message;
        b.disabled = false; b.textContent = "Analizar foto";
        if (!leerClave() || /clave no es válida/.test(e.message)) $(".error", hoja).insertAdjacentHTML("afterend", `<button class="secundario" id="otra-clave">Cambiar la clave</button>`), $("#otra-clave").onclick = () => pedirClave(() => escanearPlato(comida));
      } finally { clearTimeout(limite); }
    };
    $("#previa").scrollIntoView({ block: "nearest" });
  });
}

function resultado(r, comida) {
  hoja.innerHTML = `<div class="hoja">${cabeza("Esto es lo que veo")}
    <div class="encaje ${esc(r.encaje)}"><b>${ENCAJES[r.encaje]}</b><p>${esc(r.motivo)}</p></div>
    <form><p class="nota" style="margin-top:1rem">Revisa los gramos: por una foto solo se pueden estimar.</p><ul class="vistos">${r.alimentos.map((a, i) => `<li data-i="${i}"><input aria-label="Nombre" name="nombre" maxlength="80" required value="${esc(a.nombre)}"><button type="button" class="quitar" aria-label="Quitar ${esc(a.nombre)}">×</button>
      <span class="gramos"><input aria-label="Gramos de ${esc(a.nombre)}" name="gramos" type="number" inputmode="decimal" min="1" max="3000" step="any" required value="${a.gramos}"> g${a.confianza === "baja" ? ` <small>cantidad dudosa</small>` : ""}</span><span class="kcal"></span></li>`).join("")}</ul>
    ${r.duda ? `<p class="consejo">${esc(r.duda)}</p>` : ""}<p class="valor"></p><p class="nota" id="m"></p>
    <fieldset><legend>¿Cuándo?</legend>${opciones("comida", COMIDAS, comida || comidaPorHora())}</fieldset>${campoHora()}
    <p class="error" role="alert"></p><button class="principal">Apuntar</button></form></div>`;
  hoja.scrollTop = 0;
  const filas = () => [...hoja.querySelectorAll(".vistos li")].map(li => ({ li, a: { ...r.alimentos[li.dataset.i], nombre: $("[name=nombre]", li).value.trim(), gramos: Number($("[name=gramos]", li).value) || 0 } }));
  const ver = () => {
    const fs = filas(), s = m => fs.reduce((x, { a }) => x + a[m] * a.gramos / 100, 0);
    fs.forEach(({ li, a }) => $(".kcal", li).textContent = n(a.kcal * a.gramos / 100) + " kcal");
    $(".valor", hoja).textContent = n(s("kcal")) + " kcal";
    $("#m").textContent = `${n(s("proteina"))} g de proteína, ${n(s("hidratos"))} g de hidratos, ${n(s("grasa"))} g de grasa. ${queda() > 0 ? `${dia === hoy() ? "Hoy te quedan" : "Ese día quedaban"} ${n(queda())} kcal.` : ""}`;
    $("form > .principal", hoja).disabled = !fs.length;
  };
  $(".vistos", hoja).oninput = ver;
  $(".vistos", hoja).onclick = e => { if (e.target.closest(".quitar")) { e.target.closest("li").remove(); ver(); } };
  ver();
  $("form", hoja).onsubmit = async ev => {
    ev.preventDefault();
    const b = $("form > .principal", hoja), f = new FormData(ev.target); b.disabled = true;
    try {
      await api("entradas/varias", "POST", { dia, comida: f.get("comida"), hora: f.get("hora") || null, alimentos: filas().map(({ a: { confianza, ...a } }) => a) });
      hoja.close(); pantalla = "hoy"; cargar();
    } catch (e) { $(".error", hoja).textContent = e.message; b.disabled = false; }
  };
}

function escanearCodigo(comida) {
  if (sinEscaner()) return;
  hoja.innerHTML = `<div class="hoja">${cabeza("Código de barras")}<p>Haz una foto de cerca, con el código recto y bien iluminado.</p>${botonesFoto}
    <form><label for="numero">O escribe el número</label><div class="junto"><input id="numero" inputmode="numeric" autocomplete="off" maxlength="14" required><button class="secundario">Buscar</button></div></form>
    <p class="estado" role="status"></p><p class="error" role="alert"></p><div id="alternativa"></div></div>`;
  hoja.scrollTop = 0;
  const buscarlo = async obtener => {
    const yo = ++escaneo, estado = $(".estado", hoja), error = $(".error", hoja);
    error.textContent = ""; $("#alternativa").innerHTML = ""; estado.textContent = "Leyendo el código";
    try {
      const codigo = await obtener();
      if (yo !== escaneo) return;
      estado.textContent = `Buscando el ${codigo}`;
      const p = await buscarProducto(codigo);
      if (yo !== escaneo) return;
      if (!p) {
        estado.textContent = ""; error.textContent = "Ese producto no está en Open Food Facts o le faltan datos.";
        $("#alternativa").innerHTML = `<button class="secundario">Crearlo con su etiqueta</button>`;
        $("#alternativa button").onclick = () => crear(comida, "");
        return;
      }
      cantidad(p, comida, `<div class="encaje"><b>${p.nutriscore ? `Nutri-Score ${p.nutriscore}` : "Sin Nutri-Score"}</b><p>${p.nutriscore ? "Va de la A, la mejor calidad nutricional, a la E. " : ""}${p.nova === 4 ? "Es un producto ultraprocesado. " : ""}Una ración son ${parte(p.kcal * p.racion_g / 100)}.</p></div>`);
    } catch (e) { if (yo === escaneo) { estado.textContent = ""; error.textContent = e.message; } }
  };
  alElegir(archivo => buscarlo(() => leerCodigo(archivo)));
  $("form", hoja).onsubmit = ev => {
    ev.preventDefault();
    const c = $("#numero").value.replace(/\D/g, "");
    if (!codigoValido(c)) { $(".error", hoja).textContent = "Ese número no es correcto. Revisa que no falte ninguna cifra."; return; }
    buscarlo(async () => c);
  };
}

function crear(comida, nombre) {
  const campo = (id, l, max) => `<div><label for="${id}">${l}</label><input id="${id}" name="${id}" type="number" inputmode="decimal" min="0" max="${max}" step="any" required></div>`;
  hoja.innerHTML = `<div class="hoja">${cabeza("Nuevo alimento")}<form>
    <label for="nombre">Nombre</label><input id="nombre" name="nombre" maxlength="80" required value="${esc(nombre)}">
    <p class="nota" style="margin-top:1rem">Copia los valores por 100 g de la etiqueta.</p>
    <div class="campos">${campo("kcal", "Calorías (kcal)", 900)}${campo("proteina", "Proteína (g)", 100)}${campo("hidratos", "Hidratos (g)", 100)}${campo("grasa", "Grasa (g)", 100)}
    <div><label for="racion_g">Tu ración (g)</label><input id="racion_g" name="racion_g" type="number" inputmode="decimal" min="1" max="3000" step="any" required value="100"></div></div>
    <p class="error" role="alert"></p><button class="principal">Guardar alimento</button></form></div>`;
  $("form", hoja).onsubmit = async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    for (const k in f) if (k !== "nombre") f[k] = Number(f[k]);
    try { cantidad(await api("alimentos", "POST", f), comida); } catch (e) { $(".error", hoja).textContent = e.message; }
  };
  hoja.scrollTop = 0;
}

document.addEventListener("click", e => {
  const a = e.target.closest("[data-apuntar]"), i = e.target.closest("[data-ir]");
  if (a) buscar(a.dataset.apuntar);
  else if (i && datos) { pantalla = i.dataset.ir; pintar(); scrollTo(0, 0); }
  else if (e.target.closest("[data-cerrar]") || e.target === hoja) hoja.close();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden || hoja.open || pantalla === "perfil" || !datos?.perfil) return;
  if (dia === ultimoHoy) dia = hoy(); // ha pasado la medianoche con la app abierta
  ultimoHoy = hoy(); cargar();
});
if (!globalThis.ASCUA_API && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
Promise.resolve(globalThis.ASCUA_INICIO?.(hoy())).then(cargar);
