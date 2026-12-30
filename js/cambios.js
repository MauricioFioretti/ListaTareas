// Lo que se cambió en este dispositivo y todavía no se envió a la planilla. Acá hay cuentas nada más:
// no se toca la pantalla, ni la red, ni lo guardado. Este archivo es igual en Lista de Compras y en
// Lista de Tareas.
//
// Un item es { texto, completado, … } y se reconoce por su clave: el texto sin distinguir mayúsculas.
// Los cambios van en un Map, por clave, y son de dos tipos:
//   { item, campos }   el item tiene que estar, con estos campos en estos valores. Si no está
//                      (es nuevo, u otra persona borró la fila), se agrega "item" entero
//   { borrado: true }  el item no tiene que estar
// Además, "enviado: true" quiere decir que se intentó enviar y no se sabe si llegó.

export const claveDe = (texto) => texto.trim().toLowerCase();

// Si la planilla tiene el mismo item dos veces, vale la primera fila
export function porClave(items) {
  const mapa = new Map();
  for (const item of items) {
    const clave = claveDe(item.texto);
    if (!mapa.has(clave)) mapa.set(clave, item);
  }
  return mapa;
}

// La lista con los cambios puestos encima
export function aplicar(items, cambios) {
  const lista = porClave(items);
  for (const [clave, { borrado, item, campos }] of cambios) {
    if (borrado) lista.delete(clave);
    else lista.set(clave, lista.has(clave) ? { ...lista.get(clave), ...campos } : item);
  }
  return [...lista.values()];
}

// Lo que falta hacer de un cambio, sabiendo cómo está el item en la planilla (undefined = no está).
// Si la planilla ya está como dice el cambio, no devuelve nada.
export function loQueFalta({ borrado, item, campos }, actual) {
  if (borrado) return actual && { borrado };
  if (!actual) return { item, campos };
  const distintos = Object.entries(campos).filter(([campo, valor]) => actual[campo] !== valor);
  // "item" se pone al día, por si después otra persona borra la fila y hay que volver a agregarlo
  return distintos.length ? { item: { ...actual, ...campos }, campos: Object.fromEntries(distintos) } : undefined;
}

function unir(anterior, nuevo) {
  if (nuevo.borrado) return nuevo;
  // Se borró y se volvió a agregar: si la fila sigue estando, tiene que quedar como el item nuevo
  if (anterior.borrado) return { item: nuevo.item, campos: { ...nuevo.item } };
  return { item: nuevo.item, campos: { ...anterior.campos, ...nuevo.campos } };
}

// Cómo queda un cambio que estaba esperando (anterior, si había) cuando la persona hace otro sobre el
// mismo item. Los que se anulan entre sí, como agregar y borrar, no dejan nada; salvo que el primero
// ya haya salido: ahí la planilla puede tenerlo y también hay que enviar el segundo.
export function sumar(anterior, nuevo, actual) {
  const junto = anterior ? unir(anterior, nuevo) : nuevo;
  return anterior?.enviado ? { ...junto, enviado: true } : loQueFalta(junto, actual);
}

// Lo mínimo que hay que escribir para que la planilla quede con los cambios.
// filas es lo recién leído: [{ fila: número, item }]
export function planear(filas, cambios) {
  const plan = { editar: [], vaciar: [], agregar: [] };
  for (const [clave, cambio] of cambios) {
    const suyas = filas.filter(({ item }) => claveDe(item.texto) === clave);
    const falta = loQueFalta(cambio, suyas[0]?.item);
    if (!falta) continue;
    if (falta.borrado) plan.vaciar.push(...suyas.map(({ fila }) => fila));
    else if (suyas.length) plan.editar.push({ ...suyas[0], campos: falta.campos });
    else plan.agregar.push(falta.item);
  }
  return plan;
}
