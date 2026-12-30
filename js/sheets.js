// Pedidos a Google Sheets. Este archivo es igual en todas las páginas: las hojas y columnas
// de cada una están en planilla.js.
// Referencia: https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values

import { SPREADSHEET_ID } from "./config.js";

const BASE = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values`;
const LIMITE = 20_000;
const CODIGOS = { 401: "token_rechazado", 403: "sin_acceso", 404: "no_existe" };

export class ErrorPlanilla extends Error {
  constructor(codigo, detalle = "") {
    super(`${codigo} ${detalle}`.trim());
    this.name = "ErrorPlanilla";
    this.codigo = codigo;
  }
}

async function llamar(token, ruta, cuerpo) {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), LIMITE);
  let r, texto;
  try {
    r = await fetch(BASE + ruta, {
      method: cuerpo ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo && { "Content-Type": "application/json" }) },
      body: cuerpo && JSON.stringify(cuerpo),
      cache: "no-store",
      signal: corte.signal,
    });
    texto = await r.text();
  } catch {
    throw new ErrorPlanilla("sin_conexion");
  } finally {
    clearTimeout(reloj);
  }
  if (r.ok) return JSON.parse(texto);
  // un token viejo puede no tener el permiso de la planilla: hay que pedir otro
  const faltaPermiso = r.status === 403 && /insufficient.{0,20}scope|SCOPE_INSUFFICIENT/i.test(texto);
  const codigo =
    faltaPermiso ? "token_rechazado"
    : r.status === 403 && cuerpo ? "solo_lectura" // si tampoco pudiera leer, lo dice la próxima lectura
    : CODIGOS[r.status] ?? "error_google";
  throw new ErrorPlanilla(codigo, `${r.status} ${texto}`);
}

// Devuelve una lista de filas por cada rango, con las celdas tal como las muestra la planilla.
// Google no manda las celdas ni las filas vacías del final.
export async function leerRangos(token, rangos, opciones = {}) {
  const consulta = new URLSearchParams(opciones);
  for (const rango of rangos) consulta.append("ranges", rango);
  const { valueRanges } = await llamar(token, `:batchGet?${consulta}`);
  return valueRanges.map(({ values = [] }) => values);
}

// RAW guarda el texto tal cual. Con USER_ENTERED, "1/2 kg" podía terminar convertido en fecha
// y un texto que empiece con "=" en fórmula.
export function agregarFilas(token, rango, filas) {
  return llamar(
    token,
    `/${encodeURIComponent(rango)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { values: filas }
  );
}

// Escribe varios rangos en un solo pedido: se guardan todos o ninguno.
export function escribirRangos(token, rangos) {
  return llamar(token, ":batchUpdate", {
    valueInputOption: "RAW",
    data: Object.entries(rangos).map(([range, values]) => ({ range, values })),
  });
}
