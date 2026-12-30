// localStorage puede fallar (modo privado, lleno o bloqueado). En ese caso la página
// sigue funcionando; solo que no recuerda nada entre visitas.

export function leer(clave) {
  try { return localStorage.getItem(clave); } catch { return null; }
}

export function leerJSON(clave) {
  try { return JSON.parse(leer(clave)); } catch { return null; }
}

export function guardar(clave, valor) {
  try {
    localStorage.setItem(clave, typeof valor === "string" ? valor : JSON.stringify(valor));
  } catch {}
}

export function borrar(clave) {
  try { localStorage.removeItem(clave); } catch {}
}
