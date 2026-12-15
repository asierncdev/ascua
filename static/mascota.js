// Ascua: criatura de fuego original. Cada dibujo es la mitad izquierda; se refleja.
const ETAPAS = [
`.......o
......or
.....ory
....oryy
...oryyw
...orewy
...orywm
....oooo`,
`.......o
......oo
.....orr
...o.ory
..ororyy
..orryyy
.orryyww
.orryeww
.orrypwm
..orryyy
...ooooo`,
`.......o
......or
..o...or
..oo.ory
..orooyy
.orrryyy
.orryyyy
orryyyww
orryyeww
orryypwm
orryyyww
.orryyyy
..orryyy
...ooooo`,
`...........o
..........or
....o.....or
....oo...ory
....oro.orry
..o.orroorry
..ooorryryyy
..orrryyyyyy
.orrryyyyyyy
.orryyyywwww
orrryyywwwww
orryyyyewwww
orryyypwwwwm
orrryyywwwww
.orrryyyyyyy
..bbbbbbbbbb
.bnnbbnnnnnb
..bbbbbbbbbb`,
`...........o
..........oy
....o.....oy
....oo....oy
.....oy..ooo
......oooorr
.....oorrryy
o...oorryyyy
oyoorryyyyww
.oyorryyywww
..oorryyywww
..oorryyewww
..oorrypwwwm
..oorryyywww
.oyorryyywww
oyoorryyyyww
o...oorryyyy
.....oorrryy
......oooorr
.....oy..ooo`];
const COLOR = {o:"#A3260A",r:"#F25A1B",y:"#FFB020",w:"#FFE98A",e:"#2A0F14",p:"#FF7A4D",m:"#A3260A",b:"#4A2418",n:"#8A4B2A"};
const L = 56, A = 38; // tamaño lógico de la escena

export function dibujar(lienzo, etapa, dormida) {
  lienzo.width = L; lienzo.height = A;
  const c = lienzo.getContext("2d");
  const p = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const filas = ETAPAS[etapa].split("\n"), alto = filas.length, mitad = filas[0].length;

  function cuadro(t) {
    c.clearRect(0, 0, L, A);
    // Arco de ladrillo
    for (let y = 0; y < A; y++) {
      const b = y < 14 ? Math.round(14 - Math.sqrt(196 - (14 - y) ** 2)) : 0;
      p(3 + b, y, L - 6 - 2 * b, 1, "#B9C6E6");
      if (y % 6 === 5) p(3 + b, y, L - 6 - 2 * b, 1, "#7F90C2");
      const d = (Math.floor(y / 6) % 2) * 4;
      p(5 + d + (y < 14 ? b : 0), y, 1, 1, "#7F90C2"); p(L - 6 - d - (y < 14 ? b : 0), y, 1, 1, "#7F90C2");
    }
    for (let y = 5; y < A; y++) {
      const k = y - 5, b = k < 12 ? Math.round(12 - Math.sqrt(144 - (12 - k) ** 2)) : 0;
      p(11 + b, y, L - 22 - 2 * b, 1, "#1A0E22");
    }
    // Resplandor, más vivo si hoy ya se ha apuntado algo
    const r = (dormida ? 9 : 14) + (t % 2);
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y)), yy = 25 + y;
      if (yy > 7 && yy < A) p(28 - w, yy, 2 * w, 1, "#42161C");
    }
    p(11, A - 4, L - 22, 4, "#5B6A99"); p(11, A - 4, L - 22, 1, "#8C9BC7");
    // Criatura
    const suelo = A - 4 - alto;
    filas.forEach((fila, j) => {
      const mece = j < alto * .35 && !dormida ? [0, 1, 0, -1][t % 4] : 0;
      [...fila].forEach((s, i) => {
        if (s === ".") return;
        if (s === "e" && (dormida || t % 14 === 0)) s = "o";
        const x = 28 - mitad + i + mece, x2 = 27 + mitad - i + mece;
        p(x, suelo + j, 1, 1, COLOR[s]); p(x2, suelo + j, 1, 1, COLOR[s]);
        if (s === "e") { p(x, suelo + j - 1, 1, 1, COLOR.e); p(x2, suelo + j - 1, 1, 1, COLOR.e); }
      });
    });
    if (!dormida) for (let i = 0; i < 3; i++) {
      const y = suelo - 2 - ((t * 2 + i * 5) % 14);
      if (y > 8) p(22 + ((i * 7 + t) % 13), y, 1, 1, "#FFB020");
    }
  }
  let t = 1; cuadro(t);
  if (dormida || matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const id = setInterval(() => { if (!document.hidden) cuadro(++t); }, 220);
  return () => clearInterval(id);
}
