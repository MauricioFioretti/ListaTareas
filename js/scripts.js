import "./version-anterior.js"; // va primero: acomoda lo guardado antes de que lo lean los demás
import { claveDe } from "./cambios.js";
import { actualizar, iniciarConexion, yaSeLeyo } from "./conexion.js";
import {
  agregarItem, alCambiarOtraPestana, borrarItem, buscarItem, editarItem, olvidar, pendientes, sincronizar,
  verLista,
} from "./lista.js";
import { renovarToken, tokenVigente } from "./oauth.js";
import {
  acomodar, comparar, mostrarCartel, separarItems, sinAcentos, sinSaltos, sinSaltosPorAvisos,
} from "./pantalla.js";

const $ = (id) => document.getElementById(id);
const lista = $("lista");
const form = $("form-agregar");
const buscador = $("buscador");

// ================== LA LISTA EN PANTALLA ==================
const armadas = new Map(); // las filas ya armadas, que se usan de nuevo en el próximo dibujo

// Las completadas arriba y, dentro de cada grupo, por orden alfabético
const ordenarTareas = () =>
  verLista().sort((a, b) => b.completado - a.completado || comparar(a.texto, b.texto));

function filaDe(item) {
  const clave = claveDe(item.texto);
  if (!armadas.has(clave)) armadas.set(clave, $("plantilla-item").content.firstElementChild.cloneNode(true));
  const fila = armadas.get(clave);
  fila.item = item;
  fila.querySelector("span").textContent = item.texto;
  fila.querySelector("input").checked = item.completado;
  return fila;
}

function dibujar() {
  const palabras = sinAcentos(buscador.value).split(/\s+/).filter(Boolean);
  const coincide = (texto) => palabras.every((palabra) => texto.includes(palabra));
  const tareas = ordenarTareas().filter(({ texto }) => coincide(sinAcentos(texto)));
  const foco = document.activeElement;

  acomodar(lista, [$("vacio"), ...tareas.map(filaDe)]);
  $("vacio").hidden = tareas.length > 0;
  $("vacio").textContent =
    palabras.length ? `No hay tareas con «${buscador.value.trim()}».`
    : yaSeLeyo() ? "Todavía no hay tareas."
    : "Conectate con Google para ver las tareas.";

  // Quien usa el teclado sigue parado en la tarea que tildó, aunque haya cambiado de lugar
  if (foco !== document.activeElement) foco.focus({ preventScroll: true });
}

const redibujar = () => sinSaltos(lista.querySelectorAll(".item-container"), dibujar);

// ================== CAMBIAR LA LISTA ==================
let espera;
let sePuedeRenovar = true;

// Después de cada cambio: se ve enseguida y se envía medio segundo después, por si vienen varios
// juntos. Hay que llamarla directamente desde el toque: si venció el permiso, el navegador deja
// abrir la ventana de Google solo en ese momento.
function mostrarYEnviar() {
  redibujar();
  clearTimeout(espera);
  if (tokenVigente()) {
    sePuedeRenovar = true;
    espera = setTimeout(() => actualizar(), 500);
  } else if (sePuedeRenovar && navigator.onLine) {
    sePuedeRenovar = false; // si no se pudo, que no se abra una ventana con cada tilde
    actualizar(renovarToken);
  } else actualizar(); // avisa que el cambio quedó sin enviar
}

lista.addEventListener("change", ({ target }) => {
  editarItem(target.closest(".item-container").item, { completado: target.checked });
  mostrarYEnviar();
});

lista.addEventListener("click", ({ target }) => {
  if (target.matches(".eliminar-item")) eliminar(target.closest(".item-container").item);
});

let eliminados = [];
let sePuedeDeshacer = () => false;

function eliminar(item) {
  eliminados = sePuedeDeshacer() ? [...eliminados, item] : [item];
  borrarItem(item);
  mostrarYEnviar();

  const texto = eliminados.length > 1 ? `Se eliminaron ${eliminados.length} tareas.` : `Se eliminó «${item.texto}».`;
  sePuedeDeshacer = mostrarCartel(texto, "Deshacer", () => {
    eliminados.filter(({ texto }) => !buscarItem(texto)).forEach(agregarItem);
    mostrarYEnviar();
  });
}

// ================== AGREGAR ==================
const itemNuevo = (texto) => ({ texto, completado: false });

form.addEventListener("submit", (evento) => {
  evento.preventDefault();
  const campo = form.elements.texto;
  const texto = campo.value.trim();
  if (!texto) return;

  const repetido = buscarItem(texto);
  if (!repetido) agregarItem(itemNuevo(texto));
  campo.value = "";
  campo.focus();
  buscador.value = "";
  buscar();
  if (!repetido) mostrarYEnviar();

  mostrarCartel(repetido ? `«${repetido.texto}» ya está en la lista.` : `Se agregó «${texto}».`);
});

$("form-pegar").addEventListener("submit", (evento) => {
  evento.preventDefault();
  const textos = separarItems($("pegados").value);
  const antes = verLista().length;
  for (const texto of textos) if (!buscarItem(texto)) agregarItem(itemNuevo(texto));
  const nuevos = verLista().length - antes;
  const repetidos = textos.length - nuevos;

  $("pegados").value = "";
  if (nuevos) mostrarYEnviar();
  mostrarCartel(
    !nuevos ? "No hay nada nuevo para agregar: ya estaba todo en la lista."
    : `${nuevos === 1 ? "Se agregó 1 tarea" : `Se agregaron ${nuevos} tareas`}.`
      + (repetidos ? ` ${repetidos === 1 ? "Otra ya estaba" : `Otras ${repetidos} ya estaban`}.` : "")
  );
});

// ================== BUSCAR ==================
let alturaPrevia = null; // dónde estaba la persona cuando empezó a buscar

function buscar() {
  const buscando = Boolean(buscador.value.trim());
  if (buscando) alturaPrevia ??= scrollY;
  $("btn-limpiar").hidden = !buscador.value;
  dibujar();

  if (!buscando) {
    if (alturaPrevia !== null) scrollTo(0, alturaPrevia);
    alturaPrevia = null;
  } else if (lista.getBoundingClientRect().top < 0 || visualViewport.height < 600) {
    lista.scrollIntoView(); // que los resultados queden a la vista, aunque el teclado tape media pantalla
  }
}
buscador.addEventListener("input", buscar);
buscador.addEventListener("keydown", ({ key }) => {
  if (key === "Enter") buscador.blur(); // cierra el teclado del teléfono, que tapa los resultados
});

$("btn-limpiar").addEventListener("click", () => {
  buscador.value = "";
  buscar();
  buscador.focus({ preventScroll: true });
});

// Tildar una tarea mientras se busca no tiene que cerrar el teclado
for (const zona of [lista, $("btn-limpiar")]) {
  zona.addEventListener("mousedown", (evento) => {
    if (document.activeElement === buscador) evento.preventDefault();
  });
}

// ================== COPIAR ==================
$("btn-copiar").addEventListener("click", async () => {
  const tareas = ordenarTareas();
  if (!tareas.length) return mostrarCartel("No hay tareas para copiar.");
  try {
    await navigator.clipboard.writeText(tareas.map(({ texto }) => texto).join("\n"));
    mostrarCartel("¡Lista copiada!");
  } catch {
    mostrarCartel("No se pudo copiar la lista.");
  }
});

// ================== INICIO ==================
dibujar(); // muestra enseguida la copia de la última visita
sinSaltosPorAvisos($("lugar-aviso"), lista);
alCambiarOtraPestana(redibujar);
iniciarConexion({
  nombre: "la lista",
  pendientes,
  hayCopia: () => verLista().length > 0,
  olvidar() {
    olvidar();
    dibujar();
  },
  async sincronizar(token) {
    await sincronizar(token);
    return redibujar;
  },
});

// Para poder abrir la página sin señal. Si el navegador no lo permite, todo lo demás anda igual.
window.addEventListener("load", () => navigator.serviceWorker?.register("./sw.js").catch(() => {}));
