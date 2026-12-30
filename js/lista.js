// La lista tal como la conoce este dispositivo. Son dos cosas: lo último que se leyó de la planilla
// (remoto) y lo que se cambió acá y todavía no se envió (cambios). En pantalla se ve una encima de
// la otra. Las dos se guardan en el navegador, así no se pierde nada si se corta la conexión o se
// cierra la página. Este archivo es igual en Lista de Compras y en Lista de Tareas.

import { borrar, guardar, leerJSON } from "./almacen.js";
import { aplicar, claveDe, loQueFalta, planear, porClave, sumar } from "./cambios.js";
import { PREFIJO } from "./config.js";
import { escribirPlan, leerLista } from "./planilla.js";
import { tomarPendientes } from "./version-anterior.js";

const CLAVE_COPIA = `${PREFIJO}_cache_v1`; // lo último que se leyó de la planilla
// Cada cambio se guarda aparte, con esto más la clave del item. Si la página está abierta en dos
// pestañas, ninguna pisa los cambios de la otra.
const CLAVE_CAMBIO = `${PREFIJO}_cambio_v1:`;

let remoto = leerJSON(CLAVE_COPIA) ?? [];
const cambios = new Map();
try {
  for (const guardada of Object.keys(localStorage)) {
    if (guardada.startsWith(CLAVE_CAMBIO)) cambios.set(guardada.slice(CLAVE_CAMBIO.length), leerJSON(guardada));
  }
} catch {} // sin localStorage, la lista funciona igual pero no recuerda nada entre visitas

// ================== VER Y CAMBIAR LA LISTA ==================
export const verLista = () => aplicar(remoto, cambios);
export const buscarItem = (texto) => porClave(verLista()).get(claveDe(texto));
export const pendientes = () => cambios.size;

export const agregarItem = (item) => cambiar(item, { item, campos: {} });
export const editarItem = (item, campos) => cambiar(item, { item: { ...item, ...campos }, campos });
export const borrarItem = (item) => cambiar(item, { borrado: true });

function cambiar({ texto }, nuevo) {
  const clave = claveDe(texto);
  anotar(clave, sumar(cambios.get(clave), nuevo, porClave(remoto).get(clave)));
}

function anotar(clave, cambio) {
  if (cambio) {
    cambios.set(clave, cambio);
    guardar(CLAVE_CAMBIO + clave, cambio);
  } else {
    cambios.delete(clave);
    borrar(CLAVE_CAMBIO + clave);
  }
}

// Borra la copia. Lo que falta enviar se queda: lo hizo la persona y sale cuando entre con otra cuenta.
export function olvidar() {
  remoto = [];
  borrar(CLAVE_COPIA);
}

// El navegador avisa cuando otra pestaña cambia lo guardado
export function alCambiarOtraPestana(avisar) {
  window.addEventListener("storage", ({ key, newValue }) => {
    if (key === CLAVE_COPIA) remoto = JSON.parse(newValue) ?? [];
    else if (key?.startsWith(CLAVE_CAMBIO)) {
      const clave = key.slice(CLAVE_CAMBIO.length);
      if (newValue === null) cambios.delete(clave);
      else cambios.set(clave, JSON.parse(newValue));
    } else return;
    avisar();
  });
}

// ================== IDA Y VUELTA CON LA PLANILLA ==================
let enCurso = Promise.resolve();
let proxima = null;
let ultimoToken;

// Hay una sola vuelta a la vez: dos juntas agregarían dos veces lo mismo. Si se pide otra mientras
// tanto, espera a que termine la primera y envía lo que haya quedado.
export function sincronizar(token) {
  ultimoToken = token;
  proxima ??= enCurso.catch(() => {}).then(() => {
    proxima = null;
    enCurso = sinOtraPestana(() => idaYVuelta(ultimoToken));
    return enCurso;
  });
  return proxima;
}

// Tampoco puede haber otra vuelta en otra pestaña. Si esa tarda demasiado es porque el teléfono la
// durmió por la mitad, y se sigue sin esperarla.
async function sinOtraPestana(tarea) {
  if (!navigator.locks) return tarea(); // navegadores anteriores a 2022
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 30_000);
  try {
    return await navigator.locks.request(PREFIJO, { signal: corte.signal }, () => {
      clearTimeout(reloj);
      return tarea();
    });
  } catch (error) {
    if (!corte.signal.aborted) throw error;
    return navigator.locks.request(PREFIJO, { steal: true }, tarea);
  }
}

async function idaYVuelta(token) {
  const inicio = Date.now();
  const { filas, marca } = await leerLista(token);
  // Leer tarda 20 segundos como mucho. Si pasó más, el teléfono estuvo dormido en el medio: lo leído
  // es viejo y en esos números de fila ya puede haber otra cosa
  if (Date.now() - inicio > 30_000) return idaYVuelta(token);

  const leidos = filas.map(({ item }) => item);
  remoto = aplicar(leidos, new Map());
  for (const item of tomarPendientes()) {
    if (!buscarItem(item.texto) && !cambios.has(claveDe(item.texto))) agregarItem(item);
  }

  sacarLoHecho(); // puede haber llegado en un intento anterior, o haberlo hecho otra persona
  if (cambios.size) {
    const enviados = new Map(cambios); // lo que se cambie desde acá sale en la próxima vuelta
    for (const [clave, cambio] of enviados) anotar(clave, { ...cambio, enviado: true });
    await escribirPlan(token, planear(filas, enviados), marca);
    remoto = aplicar(leidos, enviados);
    sacarLoHecho();
  }
}

// Deja en cambios solo lo que la planilla todavía no tiene. Antes guarda la copia: si la página se
// cierra en el medio, lo que hizo la persona tiene que estar en alguno de los dos lados.
function sacarLoHecho() {
  guardar(CLAVE_COPIA, remoto);
  const items = porClave(remoto);
  for (const [clave, cambio] of [...cambios]) anotar(clave, loQueFalta(cambio, items.get(clave)));
}
