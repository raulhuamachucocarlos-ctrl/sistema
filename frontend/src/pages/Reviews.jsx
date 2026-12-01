// Reseñas: consulta de comentarios y calificaciones // Define la pantalla que lista reseñas y permite alternar su visibilidad //
import { useEffect, useState } from 'react'; // Importa los hooks de React para estado y efectos //
import { get, patch } from '../api/client'; // Importa las funciones HTTP para leer y modificar reseñas //
import { useAuth } from '../context/AuthContext'; // Importa el contexto de autenticación para identificar al usuario //
import { Star } from 'lucide-react'; // Importa el icono de estrella para representar calificaciones //

// Declara el componente funcional de reseñas //
export default function Reviews() {
  const { user } = useAuth(); // Obtiene el usuario actual desde el contexto de autenticación //
  const [reviews, setReviews] = useState([]); // Guarda la lista de reseñas devuelta por la API //
  const [summary, setSummary] = useState(null); // Guarda el resumen de promedio y conteos por estrella //
  const [error, setError] = useState(''); // Guarda mensajes de error para mostrarlos al usuario //

  // Prepara la función que carga reseñas y su resumen desde el servidor //
  async function load() {
    // Inicia el bloque que captura fallos de red o del servidor //
    try {
      const [list, sum] = await Promise.all([ // Ejecuta ambas peticiones en paralelo y espera los resultados //
        get('/api/reviews'), // Pide el listado completo de reseñas //
        get('/api/reviews/summary'), // Pide el resumen agregado de calificaciones //
      ]); // Cierra el arreglo de promesas pasado a Promise.all //
      setReviews(list); // Actualiza el estado con el listado recibido //
      setSummary(sum); // Actualiza el estado con el resumen recibido //
    // Captura cualquier error ocurrido durante la carga //
    } catch (err) {
      setError(err.message); // Muestra el mensaje de error en la interfaz //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función load //

  // Prepara el efecto que dispara la carga inicial al montar el componente //
  useEffect(() => {
    load(); // Carga las reseñas cuando el componente aparece por primera vez //
  }, []); // Cierra el efecto indicando que solo se ejecute al montar //

  // Prepara la función que oculta o muestra una reseña según el administrador //
  async function toggleVisible(id, visible) {
    // Inicia el bloque que captura errores de la petición //
    try {
      await patch(`/api/reviews/${id}/visibility`, { visible: !visible }); // Invierte la visibilidad actual mediante la API //
      load(); // Recarga los datos para reflejar el cambio en pantalla //
    // Captura errores al cambiar la visibilidad //
    } catch (err) {
      setError(err.message); // Muestra el fallo al usuario //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función toggleVisible //

  // Prepara el retorno del JSX que renderiza la pantalla //
  return (
    <div className="space-y-6"> {/* Contenedor principal con espaciado vertical entre secciones */}
      <header> {/* Encabezado con el título y la descripción de la pantalla */}
        <h2 className="font-display text-3xl">Reseñas</h2> {/* Muestra el título de la sección */}
        <p className="text-ash">Comentarios y calificaciones de clientes</p> {/* Explica qué información se muestra */}
      </header> {/* Cierra el encabezado */}

      {error && <p className="text-rocoto">{error}</p>} {/* Muestra el error solo cuando existe */}

      {/* Muestra el resumen agregado únicamente cuando la API ya lo entregó */}
      {summary && (
        <div className="rounded-2xl border border-stone/50 bg-white/80 p-4"> {/* Tarjeta contenedora del resumen */}
          <p className="font-display text-4xl">{summary.promedio || '—'} ★</p> {/* Muestra el promedio general con una estrella */}
          <p className="text-ash">{summary.total} reseñas visibles</p> {/* Indica cuántas reseñas se contabilizan */}
          <div className="mt-3 flex flex-wrap gap-3 text-sm"> {/* Fila flexible con el detalle por estrella */}
            {/* Recorre las calificaciones del cinco al uno para mostrar sus conteos */}
            {[5, 4, 3, 2, 1].map((n) => (
              <span key={n} className="rounded-full bg-stone/30 px-3 py-1"> {/* Etiqueta redondeada para cada estrella */}
                {n}★ · {summary[['uno', 'dos', 'tres', 'cuatro', 'cinco'][n - 1]]} {/* Muestra la estrella y su cantidad */}
              </span> // Cierra la etiqueta de la estrella //
            ))} {/* Cierra el mapa de estrellas */}
          </div> {/* Cierra la fila de detalle por estrella */}
        </div> // Cierra la tarjeta de resumen //
      )} {/* Cierra el bloque condicional del resumen */}

      <ul className="space-y-3"> {/* Lista vertical de reseñas */}
        {/* Recorre cada reseña para renderizar una tarjeta */}
        {reviews.map((r) => (
          <li key={r.id} className="rounded-2xl border border-stone/50 bg-white/80 p-4"> {/* Tarjeta individual de la reseña */}
            <div className="flex flex-wrap items-start justify-between gap-2"> {/* Fila con autor/producto y calificación */}
              <div> {/* Bloque con el nombre del cliente y el producto reseñado */}
                <p className="font-semibold">{r.cliente_nombre}</p> {/* Muestra quién escribió la reseña */}
                <p className="text-sm text-ash">{r.producto_nombre || 'General'}</p> {/* Muestra el producto o un texto genérico */}
              </div> {/* Cierra el bloque del autor y producto */}
              <div className="flex items-center gap-1 text-gold"> {/* Grupo de estrellas de la calificación */}
                {/* Genera tantas estrellas como puntos tenga la reseña */}
                {Array.from({ length: r.calificacion }).map((_, i) => (
                  <Star key={i} size={16} fill="currentColor" /> // Dibuja una estrella rellena //
                ))} {/* Cierra el mapa de estrellas de la reseña */}
              </div> {/* Cierra el grupo de estrellas */}
            </div> {/* Cierra la fila superior de la tarjeta */}
            <p className="mt-2 text-sm">{r.comentario}</p> {/* Muestra el texto del comentario */}
            <p className="mt-2 text-xs text-ash">{new Date(r.created_at).toLocaleString('es-PE')}</p> {/* Formatea la fecha de creación en español peruano */}
            {/* Solo el administrador puede cambiar la visibilidad */}
            {user.rol === 'admin' && (
              <button // Inicia el botón de visibilidad //
                type="button" // Evita que el botón envíe un formulario //
                onClick={() => toggleVisible(r.id, r.visible)} // Llama al cambio de visibilidad con el estado actual //
                className="mt-2 text-sm text-rocoto" // Aplica estilo de enlace rojo //
              > {/* Cierra la etiqueta de apertura del botón */}
                {r.visible ? 'Ocultar' : 'Mostrar'} {/* Muestra la acción contraria a la visibilidad actual */}
              </button> // Cierra el botón de visibilidad //
            )} {/* Cierra el bloque exclusivo para administradores */}
          </li> // Cierra la tarjeta de la reseña //
        ))} {/* Cierra el mapa de reseñas */}
      </ul> {/* Cierra la lista de reseñas */}
    </div> // Cierra el contenedor principal //
  ); // Cierra el retorno del componente //
} // Cierra el componente Reviews //
