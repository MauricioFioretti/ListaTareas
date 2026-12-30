// La conexión con Google tal como la ve la persona: estado, botón, cuenta y avisos.
// Este archivo es igual en todas las páginas; lo propio de cada una está en scripts.js.
//
// El HTML tiene que tener: estado, estado-texto, btn-actualizar, cuenta, cuenta-email,
// btn-cuenta y aviso.

import {
  cuentaGuardada, descartarToken, ErrorOAuth, pedirToken, prepararGoogle, renovarToken, tokenVigente,
} from "./oauth.js";

const $ = (id) => document.getElementById(id);
const ESPERAS = [5, 15, 45, 120]; // segundos entre reintentos si quedaron cambios sin enviar
const FALTA_ACCESO = ["sin_acceso", "solo_lectura"]; // reintentar no lo arregla

let pagina;            // lo que pasa cada página en iniciarConexion
let ultimaLectura = 0; // 0 = en esta visita todavía no se leyó la planilla
let turno = 0;         // si hay varias lecturas a la vez, vale solo la última
let ocupado = false;   // hay una actualización en curso, o una ventana de Google abierta
let reintento = 0;
let reloj;

// pagina = {
//   sincronizar(token)  lee la planilla (si hay cambios sin enviar, antes los envía) y devuelve
//                       una función que muestra lo leído: se usa solo si no hay otra lectura más nueva
//   hayCopia()          si hay algo en pantalla de la última visita
//   olvidar()           borra la copia: la cuenta ya no tiene acceso
//   pendientes()        cuántos cambios faltan enviar (solo si la página los guarda para después)
//   nombre              cómo se llama lo que se lee: "las recetas"
// }
export function iniciarConexion(opciones) {
  pagina = { pendientes: () => 0, ...opciones };
  $("btn-actualizar").addEventListener("click", () => actualizar(pedirToken, true));
  $("btn-cuenta").addEventListener("click", cambiarCuenta);
  document.addEventListener("visibilitychange", refrescarSiConviene);
  window.addEventListener("online", refrescarSiConviene);

  mostrarCuenta();
  prepararGoogle().catch(() => {}); // si falla, se avisa recién cuando haga falta
  if (cuentaGuardada() || tokenVigente()) return actualizar(renovarToken);
  mostrarEstado("offline", "Falta conectar");
}

export const yaSeLeyo = () => ultimaLectura > 0;

// ================== ESTADO Y MENSAJES ==================
export function mostrarEstado(tipo, texto) {
  $("estado").className = `sync-pill ${tipo}`;
  $("estado-texto").textContent = texto;
}

export function mostrarAviso(texto = "", tipo = "", aviso = $("aviso")) {
  aviso.textContent = texto;
  aviso.className = `aviso ${tipo}`;
  aviso.hidden = !texto;
}

function mostrarCuenta() {
  $("cuenta-email").textContent = cuentaGuardada();
  $("cuenta").hidden = !cuentaGuardada();
}

export function explicar(error, guardando = false) {
  const cuenta = cuentaGuardada() || "Esta cuenta";
  switch (error.codigo) {
    case "popup_failed_to_open":
      return "El navegador bloqueó la ventana de Google. Permití las ventanas emergentes de esta página y probá de nuevo.";
    case "popup_closed":
    case "access_denied":
      return "No se completó la conexión con Google. Podés probar de nuevo cuando quieras.";
    case "falta_permiso":
      return "Google reconoció tu cuenta, pero falta el permiso para la planilla. Tocá «Conectar» otra vez y aceptalo; si aparece una casilla, marcala.";
    case "google_no_disponible":
      return "No se pudo cargar el login de Google. Revisá la conexión, o si lo está frenando un bloqueador de anuncios.";
    case "sin_respuesta":
      return "Google no respondió. Probá de nuevo.";
    case "sin_conexion":
      return guardando
        ? "Google no respondió. Antes de guardar otra vez, actualizá y fijate si ya aparece. Lo que escribiste no se pierde."
        : "No hay conexión con Google. Probá de nuevo en un rato.";
    case "sin_acceso":
      return guardando
        ? `${cuenta} no tiene permiso para guardar cambios.`
        : `${cuenta} no tiene acceso a ${pagina.nombre}. Cambiá de cuenta o pedile acceso a quien administra la planilla.`;
    case "solo_lectura":
      return `${cuenta} no tiene permiso para guardar cambios. Cambiá de cuenta o pedíselo a quien administra la planilla.`;
    default:
      console.error(error);
      return "Google devolvió un error. Probá de nuevo en un rato.";
  }
}

function mostrarFalla(error, huboClic) {
  const { codigo } = error;
  // quien ya no tiene acceso tampoco debería seguir viendo la copia guardada
  if (codigo === "sin_acceso") {
    ultimaLectura = 0;
    pagina.olvidar();
  }

  const hayCopia = pagina.hayCopia();
  const sinRed = codigo === "sin_conexion" || navigator.onLine === false;
  const alcanzaConActualizar = sinRed
    || ["popup_failed_to_open", "google_no_disponible", "sin_respuesta", "error_google"].includes(codigo);

  $("btn-actualizar").textContent = hayCopia && alcanzaConActualizar ? "Actualizar" : "Conectar";
  const faltan = pagina.pendientes();
  mostrarEstado("offline",
    faltan ? `${sinRed ? "Sin conexión" : "Sin enviar"}: ${faltan} ${faltan === 1 ? "cambio" : "cambios"}`
    : sinRed ? "Sin conexión"
    : hayCopia ? "Sin actualizar"
    : "Falta conectar");

  if (huboClic || FALTA_ACCESO.includes(codigo)) mostrarAviso(explicar(error), "error");
  else if (faltan) {
    mostrarAviso(sinRed
      ? "Tus cambios quedaron guardados en este dispositivo. Se envían solos cuando vuelva la conexión."
      : `Tus cambios quedaron guardados en este dispositivo. Tocá «${$("btn-actualizar").textContent}» para enviarlos.`);
  } else if (hayCopia && codigo === "popup_failed_to_open") {
    mostrarAviso(`Es la copia de tu última visita. Si permitís las ventanas emergentes de esta página, se actualiza sola.`);
  } else mostrarAviso(hayCopia ? "Es la copia de tu última visita." : "");
}

// ================== IDA Y VUELTA CON LA PLANILLA ==================
// pedirNuevo dice cómo conseguir un token si no hay: renovarToken (sin mostrar pantallas),
// pedirToken (solo desde un clic) o nada (se rinde sin molestar).
export async function conToken(accion, pedirNuevo) {
  const conseguir = async () => {
    if (!pedirNuevo) throw new ErrorOAuth("sin_token");
    return pedirNuevo();
  };

  const token = tokenVigente() || await conseguir();
  try {
    return await accion(token);
  } catch (error) {
    if (error.codigo !== "token_rechazado") throw error;
    descartarToken(); // venció antes de tiempo o le quitaron el permiso
    return accion(await conseguir());
  }
}

export async function actualizar(pedirNuevo, huboClic = false) {
  const miTurno = ++turno;
  ocupado = true;
  clearTimeout(reloj);
  mostrarEstado("saving", pagina.pendientes() ? "Guardando…" : "Actualizando…");
  if (huboClic) mostrarAviso(); // si no, el aviso anterior sigue hasta saber cómo salió: así la página no salta

  let mostrar, falla;
  try {
    mostrar = await conToken((token) => pagina.sincronizar(token), pedirNuevo);
  } catch (error) {
    falla = error;
  }
  if (miTurno !== turno) return;

  ocupado = false;
  mostrarCuenta();
  if (falla) {
    mostrarFalla(falla, huboClic);
    if (pagina.pendientes() && !FALTA_ACCESO.includes(falla.codigo)) reintentarDespues();
    return;
  }
  reintento = 0;
  ultimaLectura = Date.now();
  mostrarAviso();
  mostrar?.();
  mostrarEstado("ok", "Al día");
  $("btn-actualizar").textContent = "Actualizar";
}

async function cambiarCuenta() {
  try {
    await pedirToken({ elegirCuenta: true });
  } catch (error) {
    return mostrarAviso(explicar(error), "error"); // sigue con la cuenta anterior
  }
  return actualizar(undefined, true);
}

// Al volver a la página o recuperar internet, busca lo nuevo sin abrir ventanas
function refrescarSiConviene() {
  const conviene = pagina.pendientes() || Date.now() - ultimaLectura > 60_000;
  if (document.visibilityState === "visible" && conviene) actualizarSiPuede();
}

function reintentarDespues() {
  reloj = setTimeout(actualizarSiPuede, ESPERAS[Math.min(reintento++, ESPERAS.length - 1)] * 1000);
}

// Sin permiso vigente hace falta un clic: si quedaron cambios sin enviar, lo avisa
function actualizarSiPuede() {
  if (tokenVigente()) actualizar();
  else if (pagina.pendientes() && !ocupado) mostrarFalla(new ErrorOAuth("sin_token"));
}
