// Gestión de mesas: libres, ocupadas y esperando atención // Define la pantalla que consulta y cambia el estado de las mesas //
import { useEffect, useState } from 'react'; // Importa los hooks de React para estado y efectos //
import { get, patch } from '../api/client'; // Importa las funciones HTTP para leer y actualizar mesas //
import StatusBadge from '../components/StatusBadge'; // Importa el componente que muestra visualmente el estado //
import { useSocket } from '../hooks/useSocket'; // Importa el hook de actualizaciones en tiempo real //

// Declara el componente funcional de gestión de mesas //
export default function TablesPage() {
  const [tables, setTables] = useState([]); // Guarda el listado de mesas obtenido de la API //
  const [error, setError] = useState(''); // Guarda mensajes de error para mostrarlos al usuario //

  // Prepara la función que obtiene todas las mesas del servidor //
  async function load() {
    // Inicia el bloque que captura fallos de la petición //
    try {
      setTables(await get('/api/tables')); // Guarda en el estado la respuesta de la API //
    // Captura cualquier error durante la carga //
    } catch (err) {
      setError(err.message); // Muestra el mensaje de error en la interfaz //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función load //

  // Prepara el efecto que carga las mesas al montar la pantalla //
  useEffect(() => {
    load(); // Ejecuta la carga inicial //
  }, []); // Cierra el efecto indicando que solo se ejecute al montar //

  useSocket({ 'tables:updated': load, 'orders:updated': load }); // Recarga las mesas cuando cambian las mesas o los pedidos //

  // Prepara la función que envía el nuevo estado de una mesa //
  async function changeStatus(id, estado) {
    // Inicia el bloque que captura errores de la petición //
    try {
      await patch(`/api/tables/${id}/estado`, { estado }); // Envía el nuevo estado a la API //
      load(); // Recarga el listado para reflejar el cambio //
    // Captura errores al actualizar el estado //
    } catch (err) {
      setError(err.message); // Muestra el fallo al usuario //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función changeStatus //

  // Prepara el retorno del JSX que renderiza la pantalla //
  return (
    <div className="space-y-6"> {/* Contenedor principal con espaciado vertical */}
      <header> {/* Encabezado con el título y la leyenda de estados */}
        <h2 className="font-display text-3xl">Gestión de mesas</h2> {/* Muestra el título de la sección */}
        <p className="text-ash">Estados: libre, ocupada y esperando atención</p> {/* Explica los estados posibles */}
      </header> {/* Cierra el encabezado */}

      {error && <p className="text-rocoto">{error}</p>} {/* Muestra el error solo cuando existe */}

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"> {/* Cuadrícula adaptable de tarjetas de mesa */}
        {/* Recorre cada mesa para mostrar sus datos y acciones */}
        {tables.map((t) => (
          <article key={t.id} className="rounded-2xl border border-stone/50 bg-white/80 p-4"> {/* Tarjeta individual de la mesa */}
            <p className="font-display text-3xl">Mesa {t.numero}</p> {/* Muestra el número de la mesa */}
            <p className="text-sm text-ash"> {/* Muestra zona y capacidad */}
              {t.zona} · {t.capacidad} personas {/* Interpola la zona y el aforo de la mesa */}
            </p> {/* Cierra el párrafo de zona y capacidad */}
            <div className="mt-2"> {/* Contenedor de la insignia de estado */}
              <StatusBadge status={t.estado} label={t.estado} /> {/* Muestra el estado actual de la mesa */}
            </div> {/* Cierra el contenedor de la insignia */}
            {/* Muestra el pedido asociado solo cuando la mesa lo tiene */}
            {t.pedido_estado && (
              <p className="mt-2 text-xs text-ash">Pedido: {t.pedido_estado}</p> // Muestra el estado del pedido de la mesa //
            )} {/* Cierra el bloque condicional del pedido */}
            <div className="mt-3 flex flex-wrap gap-1"> {/* Contenedor de botones para cambiar el estado */}
              {/* Recorre los tres estados posibles y crea un botón para cada uno */}
              {['libre', 'ocupada', 'esperando'].map((estado) => (
                <button // Inicia el botón de cambio de estado //
                  key={estado} // Usa el estado como clave única del botón //
                  type="button" // Evita que el botón envíe un formulario //
                  onClick={() => changeStatus(t.id, estado)} // Envía el estado elegido para esta mesa //
                  className="rounded-lg border border-stone/50 px-2 py-1 text-xs capitalize hover:bg-stone/20" // Aplica estilo de botón compacto //
                > {/* Cierra la etiqueta de apertura del botón */}
                  {estado} {/* Muestra el nombre legible del estado */}
                </button> // Cierra el botón de cambio de estado //
              ))} {/* Cierra el mapa de estados */}
            </div> {/* Cierra el contenedor de botones */}
          </article> // Cierra la tarjeta de la mesa //
        ))} {/* Cierra el mapa de mesas */}
      </div> {/* Cierra la cuadrícula de mesas */}
    </div> // Cierra el contenedor principal //
  ); // Cierra el retorno del componente //
} // Cierra el componente TablesPage //
