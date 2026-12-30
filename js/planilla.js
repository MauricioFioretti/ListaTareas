// Lectura y escritura de las tareas en Google Sheets.
// Columnas: A texto | B completado
// Z1: cuándo fue el último cambio, en milisegundos.

import { SHEET_NAME } from "./config.js";
import { agregarFilas, escribirRangos, leerRangos } from "./sheets.js";

const esSi = (celda = "") => /^(true|verdadero|1)$/i.test(celda.trim());

// Devuelve { filas: [{ fila: número, item }], marca: lo que dice Z1 }
export async function leerLista(token) {
  const [celdas, meta] = await leerRangos(token, [`${SHEET_NAME}!A2:B`, `${SHEET_NAME}!Z1`]);
  const filas = celdas.map(([texto = "", completado], i) => ({
    fila: i + 2,
    item: { texto: texto.trim(), completado: esSi(completado) },
  }));
  return { filas: filas.filter(({ item }) => item.texto), marca: Number(meta[0]?.[0]) || 0 };
}

// plan: lo que devuelve planear() en cambios.js
export async function escribirPlan(token, { editar, vaciar, agregar }, marca) {
  // Una pestaña que quedó abierta con la versión anterior mira Z1 para saber si hubo cambios:
  // tiene que ser siempre un número nuevo, aunque el reloj de este dispositivo atrase
  const rangos = { [`${SHEET_NAME}!Z1`]: [[Math.max(Date.now(), marca + 1)]] };

  // El texto va siempre, por si otra persona acaba de borrar la fila
  for (const { fila, item, campos } of editar) {
    const { texto, completado } = { ...item, ...campos };
    rangos[`${SHEET_NAME}!A${fila}:B${fila}`] = [[texto, completado]];
  }
  // La fila se vacía y no se elimina: eliminarla correría las de abajo justo cuando otro
  // dispositivo puede estar por escribir en ellas
  for (const fila of vaciar) rangos[`${SHEET_NAME}!A${fila}:B${fila}`] = [["", ""]];

  await escribirRangos(token, rangos);
  if (agregar.length) {
    await agregarFilas(token, `${SHEET_NAME}!A:B`, agregar.map(({ texto, completado }) => [texto, completado]));
  }
}
