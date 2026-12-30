// Login con Google para páginas sin servidor (Google Identity Services).
//
// Google entrega un permiso ("token") que dura 1 hora. Pedir otro abre una ventana que se
// cierra sola si la persona ya había aceptado antes.
//
// Este archivo no sabe nada de los datos ni de la pantalla: es igual en todas las páginas y
// lo propio de cada una está en config.js.
// Referencia: https://developers.google.com/identity/oauth2/web/reference/js-reference

import { borrar, guardar, leer, leerJSON } from "./almacen.js";
import { OAUTH_CLIENT_ID, OAUTH_SCOPES, PREFIJO, SCOPE_PLANILLA } from "./config.js";

const CLAVE_TOKEN = `${PREFIJO}_oauth_token_v1`; // { access_token, expires_at }
const CLAVE_EMAIL = `${PREFIJO}_oauth_email_v1`; // última cuenta conectada
const MARGEN = 60_000; // un token al que le queda menos de esto se da por vencido

export class ErrorOAuth extends Error {
  constructor(codigo) {
    super(codigo);
    this.name = "ErrorOAuth";
    this.codigo = codigo;
  }
}

let token = null;
let email = leer(CLAVE_EMAIL) || "";
let carga = null;   // promesa de la librería de Google
let cliente = null; // se crea cuando la librería termina de cargar
let pedido = null;  // pedido en curso: { promesa, ok, mal, reloj }

// ================== TOKEN GUARDADO ==================
export const cuentaGuardada = () => email;

export function tokenVigente() {
  token = leerJSON(CLAVE_TOKEN) ?? token; // otra pestaña pudo haberlo renovado
  return token && Date.now() < token.expires_at - MARGEN ? token.access_token : "";
}

export function descartarToken() {
  token = null;
  borrar(CLAVE_TOKEN);
}

// ================== PEDIR UN TOKEN ==================
// Al abrir la página: nunca muestra pantallas. Si el navegador bloquea la ventana o hace
// falta aceptar algo, falla y la persona decide cuándo conectarse.
export function renovarToken() {
  if (!email) return Promise.reject(new ErrorOAuth("sin_cuenta"));
  return pedir({ prompt: "none", login_hint: email, scope: SCOPE_PLANILLA }, 15_000);
}

// Con un clic: Google muestra pantallas solo si hacen falta. Hay que llamarla directamente
// desde el clic, sin esperar nada antes, para que el navegador no bloquee la ventana.
//
// Si ya se conoce la cuenta, pide solo la planilla. Pedir también el email hace que Google
// lo trate como dos permisos, y la primera vuelta puede volver sin el de la planilla.
export async function pedirToken({ elegirCuenta = false } = {}) {
  const opciones =
    elegirCuenta ? { prompt: "select_account", scope: OAUTH_SCOPES }
    : email ? { prompt: "", scope: SCOPE_PLANILLA, login_hint: email }
    : { prompt: "", scope: OAUTH_SCOPES };
  const nuevo = await pedir(opciones, 5 * 60_000);
  await recordarCuenta(nuevo);
  return nuevo;
}

// Hay un solo pedido a la vez y todos esperan el mismo. Si ya había una ventana abierta,
// Google reutiliza esa: volver a tocar el botón la trae de vuelta en vez de abrir otra.
function pedir(opciones, limite) {
  if (!pedido) {
    pedido = {};
    pedido.promesa = new Promise((ok, mal) => Object.assign(pedido, { ok, mal }));
  }
  const { promesa } = pedido;

  // Red de seguridad: cerrar o bloquear la ventana ya lo avisa Google por error_callback
  clearTimeout(pedido.reloj);
  pedido.reloj = setTimeout(() => terminarPedido(new ErrorOAuth("sin_respuesta")), limite);

  if (cliente) cliente.requestAccessToken(opciones);
  else prepararGoogle().then(() => cliente.requestAccessToken(opciones)).catch(terminarPedido);

  return promesa;
}

function terminarPedido(error, accessToken) {
  if (!pedido) return;
  const { ok, mal, reloj } = pedido;
  pedido = null;
  clearTimeout(reloj);
  if (error) mal(error);
  else ok(accessToken);
}

function alResponder(respuesta) {
  if (respuesta.error) return terminarPedido(new ErrorOAuth(respuesta.error));

  // Google puede devolver un token sin el permiso de la planilla: no sirve para leerla, pero
  // sí para saber qué cuenta es, y así el próximo intento pide solo lo que falta
  if (!window.google.accounts.oauth2.hasGrantedAllScopes(respuesta, SCOPE_PLANILLA)) {
    recordarCuenta(respuesta.access_token).then(() => terminarPedido(new ErrorOAuth("falta_permiso")));
    return;
  }

  token = {
    access_token: respuesta.access_token,
    expires_at: Date.now() + respuesta.expires_in * 1000,
  };
  guardar(CLAVE_TOKEN, token);
  terminarPedido(null, token.access_token);
}

// El email evita tener que elegir la cuenta cada vez. Si no se puede leer, no es grave.
async function recordarCuenta(accessToken) {
  try {
    const r = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!r.ok) return;
    email = ((await r.json()).email || "").toLowerCase();
    guardar(CLAVE_EMAIL, email);
  } catch {}
}

// ================== LIBRERÍA DE GOOGLE ==================
export function prepararGoogle() {
  carga ??= new Promise((listo, fallo) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => {
      cliente = window.google.accounts.oauth2.initTokenClient({
        client_id: OAUTH_CLIENT_ID,
        scope: OAUTH_SCOPES,
        callback: alResponder,
        error_callback: (e) => terminarPedido(new ErrorOAuth(e?.type || "unknown")),
      });
      listo();
    };
    script.onerror = () => {
      carga = null; // permite reintentar
      script.remove();
      fallo(new ErrorOAuth("google_no_disponible"));
    };
    document.head.append(script);
  });
  return carga;
}
