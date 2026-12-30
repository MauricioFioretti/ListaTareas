// Todo lo que cambia de una página a otra está en este archivo.

// Planilla donde se guardan las tareas
export const SPREADSHEET_ID = "1pDZcf3ca_6_3pDolWWCY4P0132sv9VVjRSL6O6-EIo0";
export const SHEET_NAME = "Items"; // pestaña/hoja

// Login con Google
export const OAUTH_CLIENT_ID = "917192108969-6d693ji2l5ku1vsje8s6brvio2j01hio.apps.googleusercontent.com";
export const SCOPE_PLANILLA = "https://www.googleapis.com/auth/spreadsheets"; // leer y escribir
export const OAUTH_SCOPES = `openid email ${SCOPE_PLANILLA}`;

// Prefijo de lo que se guarda en el navegador. Todas las páginas de un mismo github.io
// comparten ese espacio, así que cada una necesita un prefijo distinto.
export const PREFIJO = "tareas";
