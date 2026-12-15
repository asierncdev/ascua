import { dibujar } from "./mascota.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n = (x, d = 0) => Number(x).toLocaleString("es-ES", { maximumFractionDigits: d, useGrouping: "always" });
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoy = () => iso(new Date());
const COMIDAS = { desayuno: "Desayuno", comida: "Comida", cena: "Cena", picoteo: "Picoteo" };
const vista = $("#vista"), hoja = $("#hoja"), barra = $("#barra");
let dia = hoy(), ultimoHoy = dia, pantalla = "hoy", datos = null, parar = () => {}, turno = 0;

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
  if (nuevo || pantalla === "perfil") pintarPerfil(nuevo); else pintarHoy();
  barra.querySelectorAll("[data-ir]").forEach(b => b.dataset.ir === pantalla ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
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
    <ul>${es.map(e => `<li><span>${esc(e.nombre)} <small>${n(e.gramos)} g</small></span><span>${n(e.kcal)}</span><button class="quitar" data-quitar="${e.id}" aria-label="Quitar ${esc(e.nombre)}">×</button></li>`).join("")}</ul></div>`;
  }).join("")}</section>
  <section><h2>Misiones del día</h2><ul>${misiones.map(m => `<li class="tarea ${m.hecha ? "hecha" : ""}"><span class="casilla" role="img" aria-label="${m.hecha ? "Conseguida" : "Pendiente"}"></span>
    <div><b>${esc(m.nombre)}</b><br><small>${esc(m.texto)}${m.progreso && !m.hecha ? ` (${n(m.progreso[0])} de ${n(m.progreso[1])}${m.clave === "proteina" ? " g" : ""})` : ""}${m.clave === "rango" && esHoy ? ". Se valora al terminar el día" : ""}</small></div><span class="xp">+${m.xp}</span></li>`).join("")}</ul></section>`;
  parar = dibujar($(".horno"), j.etapa, !entradas.length);
  const mover = x => { const d = new Date(dia + "T12:00"); d.setDate(d.getDate() + x); dia = iso(d); cargar(); };
  $("#antes").onclick = () => mover(-1);
  $("#despues").onclick = () => mover(1);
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

/* ---- Apuntar ---- */
const cabeza = t => `<div class="cabeza"><h2>${t}</h2><button type="button" class="secundario" data-cerrar>Cerrar</button></div>`;
function comidaPorHora() { const h = new Date().getHours(); return h < 12 ? "desayuno" : h < 17 ? "comida" : h < 20 ? "picoteo" : "cena"; }

function buscar(comida) {
  hoja.innerHTML = `<div class="hoja">${cabeza("¿Qué has comido?")}
    <label for="q">Busca un alimento</label><input id="q" type="search" autocomplete="off" placeholder="Pollo, manzana, arroz">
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
  if (!hoja.open) hoja.showModal();
  hoja.scrollTop = 0;
}

function cantidad(a, comida) {
  const r = a.racion_g;
  hoja.innerHTML = `<div class="hoja">${cabeza(esc(a.nombre))}<form>
    <label for="g">Cantidad en gramos</label><input id="g" type="number" inputmode="decimal" min="1" max="3000" step="any" required value="${r}">
    <div class="fichas">${[.5, 1, 1.5, 2].map(x => `<button type="button" class="secundario" data-g="${Math.round(r * x)}">${x === 1 ? esc(a.racion) : "× " + n(x, 1)}</button>`).join("")}</div>
    <p class="valor"></p><p class="nota" id="m"></p>
    <fieldset><legend>¿Cuándo?</legend>${opciones("comida", COMIDAS, comida || comidaPorHora())}</fieldset>
    <p class="error" role="alert"></p><button class="principal">Apuntar</button></form>
    <p class="nota" style="margin-top:1rem">${a.propio ? "Valores que escribiste tú." : "Valores medios orientativos. La marca y la receta los cambian."}</p></div>`;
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
      await api("entradas", "POST", { dia, comida: new FormData(ev.target).get("comida"), alimento_id: a.id, gramos: Number(g.value) });
      hoja.close(); pantalla = "hoy"; cargar();
    } catch (e) { $(".error", hoja).textContent = e.message; b.disabled = false; }
  };
  hoja.scrollTop = 0;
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
