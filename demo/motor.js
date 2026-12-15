// Copia en JavaScript de las reglas del servidor, para la demo y la versión de móvil, que no usan servidor.
// construir.py le inyecta las constantes de Python (C); tests/test_demo.py compara ambos.
function crearMotor(C, leer, guardar) {
  const M = ["kcal", "proteina", "hidratos", "grasa"];
  const r1 = x => Math.round(x * 10) / 10;
  const llano = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const vacio = () => ({ perfil: null, propios: [], entradas: [], objetivos: {}, pesos: {}, agua: {}, ejercicios: [], id: 1, extra: 0 });
  const fecha = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Completa los datos guardados por versiones anteriores, que no tenían peso, agua ni ejercicio.
  const poner = x => {
    S = { ...vacio(), ...x };
    if (S.perfil && !Object.keys(S.pesos).length) S.pesos[fecha(new Date())] = S.perfil.peso;
  };
  let S; poner(leer());
  const alimentos = () => [...S.propios, ...C.foods];
  const falla = t => { throw new Error(t); };

  function objetivo(p) {
    const bmr = 10 * p.peso + 6.25 * p.altura - 5 * p.edad + C.constante[p.genero];
    const gasto = bmr * C.actividad[p.actividad];
    let meta = p.objetivo, aviso = null;
    if (meta === "perder" && p.peso / (p.altura / 100) ** 2 < 18.5) {
      meta = "mantener";
      aviso = "Tu peso ya es bajo para tu altura, así que el objetivo se calcula para mantenerlo. Si quieres perder peso, consúltalo antes con tu médico.";
    }
    const suelo = Math.max(bmr, C.minimo[p.genero]);
    let kcal = gasto * C.ajuste[meta];
    if (kcal < suelo) {
      kcal = suelo;
      if (meta === "perder") aviso = "Hemos subido el objetivo hasta el mínimo diario que la app considera prudente.";
    }
    const prot = Math.min(p.peso, 25 * (p.altura / 100) ** 2) * C.proteina[meta];
    kcal = Math.round(kcal / 10) * 10;
    const grasa = kcal * .3 / 9;
    return { kcal, proteina: Math.round(prot), hidratos: Math.round(Math.max((kcal - prot * 4 - grasa * 9) / 4, 0)), grasa: Math.round(grasa), gasto: Math.round(gasto), aviso };
  }
  const suma = (es, m) => es.reduce((s, e) => s + e[m], 0);
  function misiones(es, o, cerrado) {
    const kcal = suma(es, "kcal"), verdes = es.filter(e => ["fruta", "verdura"].includes(e.grupo) && e.gramos >= 60).length;
    const pr = { primer: [Math.min(es.length, 1), 1], comidas: [Math.min(new Set(es.map(e => e.comida)).size, 3), 3],
      verde: [Math.min(verdes, 2), 2], proteina: [Math.min(Math.round(suma(es, "proteina")), o.proteina), o.proteina] };
    return Object.entries(C.misiones).map(([clave, [nombre, texto, xp]]) => {
      const p = pr[clave] || null;
      return { clave, nombre, texto, xp, progreso: p, hecha: p ? p[0] >= p[1] : cerrado && .9 * o.kcal <= kcal && kcal <= 1.1 * o.kcal };
    });
  }
  const tope = n => 50 * n * (n - 1);
  function juego(xp) {
    let nivel = 1; while (xp >= tope(nivel + 1)) nivel++;
    let etapa = 0; C.etapas.forEach(([n], i) => { if (nivel >= n) etapa = i; });
    const s = C.etapas[etapa + 1];
    return { xp, nivel, xp_nivel: xp - tope(nivel), xp_siguiente: tope(nivel + 1) - tope(nivel), etapa, nombre_etapa: C.etapas[etapa][1], proxima_etapa: s ? { nivel: s[0], nombre: s[1] } : null };
  }
  function estado(dia, hoy) {
    if (!S.perfil) return { perfil: null };
    const actual = objetivo(S.perfil), dias = {};
    for (const e of S.entradas) (dias[e.dia] ||= []).push(e);
    let xp = S.extra;
    for (const d in dias) for (const m of misiones(dias[d], S.objetivos[d] || actual, d < hoy)) if (m.hecha) xp += m.xp;
    const es = dias[dia] || [], o = S.objetivos[dia] || actual;
    return { perfil: S.perfil, objetivo: Object.fromEntries(M.map(m => [m, o[m]])), gasto: actual.gasto, aviso: actual.aviso, entradas: es,
      total: Object.fromEntries(M.map(m => [m, r1(suma(es, m))])), misiones: misiones(es, o, dia < hoy), juego: juego(xp), dias: Object.keys(dias).length,
      agua: S.agua[dia] || 0, ejercicios: S.ejercicios.filter(e => e.dia === dia) };
  }
  function aplicarPeso(hoy) {
    const ult = Object.keys(S.pesos).sort().pop();
    if (S.perfil.peso === S.pesos[ult]) return;
    S.perfil = { ...S.perfil, peso: S.pesos[ult] }; S.objetivos[hoy] = objetivo(S.perfil);
  }
  function progreso(hasta, cuantos) {
    const dias = [];
    for (let i = cuantos - 1; i >= 0; i--) {
      const x = new Date(hasta + "T12:00"); x.setDate(x.getDate() - i);
      const dia = fecha(x), es = S.entradas.filter(e => e.dia === dia);
      dias.push({ dia, kcal: es.length ? Math.round(suma(es, "kcal")) : null, proteina: es.length ? Math.round(suma(es, "proteina")) : null,
        objetivo: S.objetivos[dia]?.kcal ?? null, agua: S.agua[dia] || 0, minutos: suma(S.ejercicios.filter(e => e.dia === dia), "minutos") });
    }
    return { pesos: Object.keys(S.pesos).sort().map(dia => ({ dia, peso: S.pesos[dia] })), dias };
  }
  function insertar(b, a, gramos) {
    const e = { id: S.id++, dia: b.dia, comida: b.comida, nombre: a.nombre, grupo: a.grupo, gramos, hora: b.hora || null };
    for (const m of M) e[m] = r1(a[m] * gramos / 100);
    S.entradas.push(e); return e.id;
  }
  async function api(ruta, metodo = "GET", b) {
    const u = new URL(ruta, "http://x/"), q = u.searchParams, via = metodo + " " + u.pathname.split("/")[1];
    if (via === "GET estado") return structuredClone(estado(q.get("dia"), q.get("hoy")));
    if (via === "GET alimentos") {
      const t = llano(q.get("q") || ""), ps = t.split(/\s+/).filter(Boolean), usos = {};
      for (const e of S.entradas) usos[e.nombre] = (usos[e.nombre] || 0) + 1;
      const clave = a => llano(a.nombre).startsWith(t.trim()) ? 0 : 1;
      return alimentos().filter(a => ps.every(p => llano(a.nombre).includes(p)))
        .sort((a, c) => (usos[c.nombre] || 0) - (usos[a.nombre] || 0) || clave(a) - clave(c)).slice(0, 40);
    }
    if (via === "GET progreso") return progreso(q.get("hasta"), Number(q.get("dias") || 7));
    let res = null;
    const ultimo = u.pathname.split("/")[2];
    if (via === "PUT perfil") {
      if (S.perfil?.peso !== b.peso) S.pesos[q.get("hoy")] = b.peso;
      S.perfil = b; res = objetivo(b); S.objetivos[q.get("hoy")] = res;
    } else if (via === "POST alimentos") {
      const nombre = b.nombre.trim();
      if (!nombre) falla("Escribe un nombre");
      if (b.proteina + b.hidratos + b.grasa > 101) falla("La suma de proteína, hidratos y grasa no puede pasar de 100 g");
      if (alimentos().some(a => llano(a.nombre) === llano(nombre))) falla("Ya existe un alimento con ese nombre");
      res = { ...b, nombre, id: "p" + S.id++, grupo: "propio", racion: "1 ración", propio: 1 }; S.propios.push(res);
    } else if (via === "POST entradas" && ultimo === "varias") {
      S.objetivos[b.dia] ||= objetivo(S.perfil);
      res = { ids: b.alimentos.map(a => insertar(b, a, a.gramos)) };
    } else if (via === "POST entradas") {
      const a = alimentos().find(x => x.id === b.alimento_id) || falla("Ese alimento no existe");
      S.objetivos[b.dia] ||= objetivo(S.perfil);
      res = { id: insertar(b, a, b.gramos) };
    } else if (via === "DELETE entradas") {
      S.entradas = S.entradas.filter(e => e.id !== Number(ultimo));
    } else if (via === "PUT peso") {
      S.pesos[b.dia] = b.peso; aplicarPeso(q.get("hoy")); res = b;
    } else if (via === "DELETE peso") {
      if (Object.keys(S.pesos).length < 2) falla("Tiene que quedar al menos un peso");
      delete S.pesos[ultimo]; aplicarPeso(q.get("hoy"));
    } else if (via === "PUT agua") {
      S.agua[b.dia] = b.ml; res = b;
    } else if (via === "POST ejercicios") {
      const e = { id: S.id++, dia: b.dia, hora: b.hora || null, tipo: b.tipo, minutos: b.minutos,
        kcal: Math.round(C.ejercicios[b.tipo][1] * S.perfil.peso * b.minutos / 60) };
      S.ejercicios.push(e); res = { id: e.id, kcal: e.kcal };
    } else if (via === "DELETE ejercicios") {
      S.ejercicios = S.ejercicios.filter(e => e.id !== Number(ultimo));
    }
    guardar(S); return res;
  }
  return {
    api,
    vacia: () => !S.perfil,
    reiniciar() { poner(null); guardar(S); },
    copia: () => JSON.stringify({ app: "ascua", version: 2, datos: S }),
    restaurar(texto) {
      const mal = () => falla("Ese archivo no es una copia de Ascua");
      let d; try { d = JSON.parse(texto); } catch { mal(); }
      const x = d?.app === "ascua" && d.datos, num = v => Number.isFinite(v);
      if (!x?.perfil || !C.constante[x.perfil.genero] || !C.actividad[x.perfil.actividad] || !C.ajuste[x.perfil.objetivo]
        || !["edad", "altura", "peso"].every(k => num(x.perfil[k])) || !x.objetivos || !Array.isArray(x.propios) || !Array.isArray(x.entradas)
        || ![...x.entradas, ...x.propios].every(e => typeof e.nombre === "string" && M.every(m => num(e[m])))
        || !x.entradas.every(e => num(e.id) && num(e.gramos) && /^\d{4}-\d\d-\d\d$/.test(e.dia))
        || ![...x.entradas, ...(x.ejercicios || [])].every(e => e.hora == null || /^\d\d:\d\d$/.test(e.hora))
        || ![x.pesos, x.agua].every(o => Object.entries(o || {}).every(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && num(v)))
        || !(x.ejercicios || []).every(e => num(e.id) && C.ejercicios[e.tipo] && num(e.minutos) && num(e.kcal) && /^\d{4}-\d\d-\d\d$/.test(e.dia))
        || !x.propios.every(a => num(a.racion_g)) || !Object.values(x.objetivos).every(o => M.every(m => num(o[m])))) mal();
      poner({ ...x, extra: 0, id: 1 + Math.max(Number(x.id) || 0, ...x.entradas.map(e => e.id)) }); guardar(S);
    },
    etapaSiguiente(hoy) {
      const j = estado(hoy, hoy).juego;
      S.extra += (j.proxima_etapa ? tope(j.proxima_etapa.nivel) : S.extra ? j.xp - S.extra : j.xp) - j.xp;
      guardar(S);
    },
  };
}
