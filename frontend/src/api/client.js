// Cliente HTTP hacia el API Menu4D //
const API_URL = import.meta.env.VITE_API_URL || ''; // toma la URL del entorno o usa ruta relativa

// Lee el JWT guardado en localStorage //
function getToken() { // lee el token de autenticación almacenado
  return localStorage.getItem('menu4d_token'); // devuelve el JWT guardado o null
} // cierra getToken

// Petición genérica con JSON y manejo de errores //
export async function api(path, options = {}) { // centraliza las peticiones al API
  const headers = { // prepara las cabeceras de la petición
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), // omite Content-Type para FormData
    ...options.headers, // permite sobrescribir cabeceras desde la llamada
  }; // cierra el objeto de cabeceras

  const token = getToken(); // obtiene el JWT actual
  if (token) headers.Authorization = `Bearer ${token}`; // Adjunta JWT //

  // compone la URL y configura la petición con las opciones recibidas
  const res = await fetch(`${API_URL}${path}`, {
    ...options, // conserva el método y las demás opciones
    headers, // aplica las cabeceras calculadas
    // serializa el cuerpo como JSON salvo que sea FormData
    body:
      options.body && !(options.body instanceof FormData) // comprueba si hay cuerpo y no es FormData
        ? JSON.stringify(options.body) // convierte el cuerpo a JSON
        : options.body, // conserva el cuerpo original en FormData u otros casos
  }); // cierra la llamada a fetch

  const data = await res.json().catch(() => ({})); // parsea la respuesta o usa un objeto vacío
  if (!res.ok) { // detecta respuestas de error
    throw new Error(data.message || 'Error en la solicitud'); // lanza el mensaje del servidor o uno genérico
  } // cierra el bloque de error
  return data; // devuelve los datos interpretados
} // cierra api

// Atajos por método HTTP //
export const get = (path) => api(path); // atajo para peticiones GET
export const post = (path, body) => api(path, { method: 'POST', body }); // atajo para POST
export const put = (path, body) => api(path, { method: 'PUT', body }); // atajo para PUT
export const patch = (path, body) => api(path, { method: 'PATCH', body }); // atajo para PATCH
export const del = (path) => api(path, { method: 'DELETE' }); // atajo para DELETE
