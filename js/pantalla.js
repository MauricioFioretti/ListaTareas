// Herramientas para mostrar la lista. Este archivo es igual en Lista de Compras y en Lista de Tareas.

const $ = (id) => document.getElementById(id);

// ================== TEXTOS ==================
export const sinAcentos = (texto) => texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
export const comparar = new Intl.Collator("es").compare; // orden alfabético

// Uno por línea o, si está todo en una línea, separados por comas (sin cortar "1,5 kg")
export function separarItems(texto) {
  const limpio = texto.trim();
  const partes = limpio.includes("\n") ? limpio.split("\n") : limpio.match(/(?:\d,\d|[^,])+/g) ?? [];
  return partes.map((parte) => parte.trim()).filter(Boolean);
}

// ================== DIBUJAR ==================
// Deja estos hijos, en este orden, tocando solo los que cambiaron: un tilde mueve una fila y no hace
// falta volver a armar las doscientas
export function acomodar(padre, hijos) {
  const quedan = new Set(hijos);
  for (const nodo of [...padre.children]) if (!quedan.has(nodo)) nodo.remove();
  hijos.forEach((hijo, i) => {
    const actual = padre.children[i];
    if (actual === hijo) return;
    if (actual?.nextElementSibling === hijo) actual.remove(); // va más abajo: se pone cuando le toque
    else padre.insertBefore(hijo, actual ?? null);
  });
}

// Hace un cambio en la lista sin que se corra lo que la persona está mirando: toma como referencia lo
// primero que se ve y que después sigue en su lugar
export function sinSaltos(nodos, cambiar) {
  const visibles = [];
  for (const nodo of nodos) {
    const { top, bottom } = nodo.getBoundingClientRect();
    if (bottom > 0 && top < innerHeight) visibles.push({ nodo, top, padre: nodo.parentNode });
  }
  cambiar();
  const quieto = visibles.find(({ nodo, padre }) => nodo.offsetParent && nodo.parentNode === padre);
  if (quieto) scrollBy(0, quieto.nodo.getBoundingClientRect().top - quieto.top);
}

// Lo mismo para los avisos, que aparecen arriba de la lista
export function sinSaltosPorAvisos(lugar, lista) {
  let alto = lugar.offsetHeight;
  new ResizeObserver(() => {
    const cambio = lugar.offsetHeight - alto;
    alto += cambio;
    if (lista.getBoundingClientRect().top < 0) scrollBy(0, cambio);
  }).observe(lugar);
}

// ================== CARTEL DE ABAJO ==================
let reloj;
let ultimo = 0;

// Muestra un mensaje corto, con un botón si hace falta. Devuelve una función que dice si sigue a la vista.
export function mostrarCartel(texto, boton = "", alTocar) {
  const cartel = $("cartel");
  const cerrar = () => { cartel.hidden = true; };
  const este = ++ultimo;

  $("cartel-texto").textContent = texto;
  $("cartel-boton").textContent = boton;
  $("cartel-boton").hidden = !boton;
  $("cartel-boton").onclick = () => { cerrar(); alTocar(); };
  cartel.hidden = false;
  clearTimeout(reloj);
  reloj = setTimeout(cerrar, boton ? 8000 : 3000);
  return () => este === ultimo && !cartel.hidden;
}
