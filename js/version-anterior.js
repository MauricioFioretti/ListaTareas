// La versión anterior de la página guardaba otras cosas en el navegador. Acá se rescata lo que sirve
// y se borra el resto. Se puede eliminar a mediados de 2027, junto con lo que lo usa en lista.js y
// scripts.js: para entonces todos los dispositivos ya habrán pasado por acá.

import { borrar, guardar, leer, leerJSON } from "./almacen.js";

const COPIA = "tareas_drive_cache_v1";        // { items }: la última lista que se vio
const PENDIENTES = "tareas_drive_pending_v1"; // { items }: la lista entera, si algo quedó sin enviar
const YA_NO_SE_USAN = [
  "tareas_drive_tombstones_v1", "lista_tareas_sheet_title_v1", "lista_tareas_cache_data_v1",
  "lista_tareas_cache_ts_v1",
];

// Al abrir la página: la copia
if (leerJSON(COPIA)?.items && !leer("tareas_cache_v1")) guardar("tareas_cache_v1", leerJSON(COPIA).items);
for (const clave of [COPIA, ...YA_NO_SE_USAN]) borrar(clave);

// Lo que quedó sin enviar es la lista entera y no dice qué se había cambiado. Lo único seguro es
// agregar las tareas que en la planilla no están: de eso se encarga lista.js después de leerla.
export function tomarPendientes() {
  const items = leerJSON(PENDIENTES)?.items ?? [];
  borrar(PENDIENTES);
  return items;
}
