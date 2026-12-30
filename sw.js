// Permite abrir la página sin señal: el navegador deja este archivo instalado y, cada vez que se abre
// la página, pasa por acá. Guarda una copia de los archivos; de la lista se ocupa lista.js.
// Es igual en Lista de Compras y en Lista de Tareas.
//
// Para apagarlo no alcanza con borrarlo, porque ya está instalado en los teléfonos: hay que poner
// ACTIVO en false y publicar. Cada uno lo saca la próxima vez que abre la página.

const ACTIVO = true;
const COPIA = `copia de ${registration.scope}`; // el espacio es de todas las páginas de github.io
const LIMITE = 3000; // con mala señal, cuánto se espera antes de abrir la copia

self.addEventListener("install", (evento) => {
  skipWaiting();
  if (ACTIVO) evento.waitUntil(renovarCopia());
});

self.addEventListener("activate", (evento) => {
  if (!ACTIVO) evento.waitUntil(Promise.all([caches.delete(COPIA), registration.unregister()]));
});

self.addEventListener("fetch", (evento) => {
  const { method, url } = evento.request;
  // Lo que va a Google no se toca
  if (ACTIVO && method === "GET" && url.startsWith(registration.scope)) evento.respondWith(responder(evento));
});

async function responder(evento) {
  const { request } = evento;
  if (request.mode === "navigate") {
    const renovada = renovarCopia().catch(() => {}); // sin conexión, sigue la copia anterior
    evento.waitUntil(renovada); // si pasa el límite, sigue bajando para la próxima visita
    await Promise.race([renovada, new Promise((seguir) => setTimeout(seguir, LIMITE))]);
  }
  const copia = await caches.open(COPIA);
  return await copia.match(request.url.replace("/index.html", "/"), { ignoreSearch: true }) ?? fetch(request);
}

// Baja la página y los archivos que nombra index.html, y recién cuando están todos reemplaza la copia.
// Así nunca quedan mezclados los de dos versiones, que juntos podrían no andar.
async function renovarCopia() {
  const pagina = await bajar("./");
  const html = await pagina.clone().text();
  const rutas = [...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map(([, ruta]) => ruta);
  const archivos = await Promise.all(rutas.map(bajar));

  if (!pagina.ok) return;
  await caches.delete(COPIA);
  const copia = await caches.open(COPIA);
  await copia.put("./", pagina);
  for (const [i, archivo] of archivos.entries()) if (archivo.ok) await copia.put(rutas[i], archivo);
}

// Espera el archivo entero: si la conexión se corta por la mitad, falla. Se guarda sin las cabeceras
// de GitHub, que dicen "sirve por 10 minutos": con eso, el navegador mezclaría archivos ya usados con
// los nuevos.
async function bajar(ruta) {
  const respuesta = await fetch(ruta, { cache: "no-cache" }); // si no cambió, no lo baja de nuevo
  return new Response(await respuesta.blob(), { status: respuesta.status });
}
