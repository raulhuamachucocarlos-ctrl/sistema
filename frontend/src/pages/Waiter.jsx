// Vista Mozo: ver pedidos listos, mesas y registrar entregas // Define la pantalla del mozo con pedidos listos y estado de mesas //
import { useEffect, useState } from 'react'; // Importa los hooks de React para estado y efectos //
import { get, patch } from '../api/client'; // Importa las funciones HTTP para leer y actualizar pedidos //
import { ORDER_STATUS_LABEL, money } from '../utils/roles'; // Importa etiquetas de estado y el formateador de dinero //
import StatusBadge from '../components/StatusBadge'; // Importa el componente que muestra visualmente el estado //
import { useSocket } from '../hooks/useSocket'; // Importa el hook de actualizaciones en tiempo real //

// Declara el componente funcional de la vista del mozo //
export default function Waiter() {
  const [orders, setOrders] = useState([]); // Guarda los pedidos que están listos para entrega //
  const [tables, setTables] = useState([]); // Guarda el listado de mesas //
  const [error, setError] = useState(''); // Guarda mensajes de error para mostrarlos al usuario //

  // Prepara la función que carga pedidos listos y mesas en paralelo //
  async function load() {
    // Inicia el bloque que captura fallos de las peticiones //
    try {
      const [ready, mesas] = await Promise.all([ // Ejecuta ambas consultas a la vez y espera los resultados //
        get('/api/orders?estado=listo'), // Pide únicamente los pedidos en estado listo //
        get('/api/tables'), // Pide el listado completo de mesas //
      ]); // Cierra el arreglo de promesas pasado a Promise.all //
      setOrders(ready); // Actualiza el estado con los pedidos listos //
      setTables(mesas); // Actualiza el estado con las mesas //
    // Captura cualquier error durante la carga //
    } catch (err) {
      setError(err.message); // Muestra el mensaje de error en la interfaz //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función load //

  // Prepara el efecto que dispara la carga inicial al montar la pantalla //
  useEffect(() => {
    load(); // Ejecuta la carga inicial //
  }, []); // Cierra el efecto indicando que solo se ejecute al montar //

  // Prepara la suscripción a eventos que deben refrescar la vista //
  useSocket({
    'orders:ready': load, // Recarga cuando un pedido pasa a estar listo //
    'orders:updated': load, // Recarga cuando cambia cualquier pedido //
    'tables:updated': load, // Recarga cuando cambia el estado de una mesa //
  }); // Cierra la configuración del socket //

  // Prepara la función que marca un pedido como entregado //
  async function deliver(id) {
    // Inicia el bloque que captura errores de la petición //
    try {
      await patch(`/api/orders/${id}/estado`, { estado: 'entregado' }); // Envía el nuevo estado entregado a la API //
      load(); // Recarga los datos para quitar el pedido de la lista de listos //
    // Captura errores al registrar la entrega //
    } catch (err) {
      setError(err.message); // Muestra el fallo al usuario //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función deliver //

  // Prepara el retorno del JSX que renderiza la pantalla //
  return (
    <div className="space-y-6"> {/* Contenedor principal con espaciado vertical */}
      <header> {/* Encabezado con el título y la descripción */}
        <h2 className="font-display text-3xl">Mozo</h2> {/* Muestra el título de la vista */}
        <p className="text-ash">Ver pedidos listos, registrar entregas e identificar mesas</p> {/* Explica las acciones disponibles */}
      </header> {/* Cierra el encabezado */}

      {error && <p className="text-rocoto">{error}</p>} {/* Muestra el error solo cuando existe */}

      <section className="grid gap-4 lg:grid-cols-2"> {/* Sección con dos columnas: pedidos y mesas */}
        <div className="space-y-3"> {/* Columna izquierda con los pedidos listos */}
          <h3 className="font-semibold">Pedidos listos</h3> {/* Título de la lista de pedidos */}
          {orders.length === 0 && <p className="text-sm text-ash">Nada pendiente de entrega</p>} {/* Avisa cuando no hay pedidos */}
          {/* Recorre cada pedido listo para mostrar sus detalles */}
          {orders.map((order) => (
            <article key={order.id} className="rounded-2xl border border-stone/50 bg-white/80 p-4"> {/* Tarjeta individual del pedido */}
              <div className="flex justify-between gap-2"> {/* Fila con código/mesa y estado */}
                <div> {/* Bloque con el código y la mesa del pedido */}
                  <p className="font-display text-xl">{order.codigo}</p> {/* Muestra el código identificador del pedido */}
                  <p className="text-sm text-ash">Mesa {order.mesa_numero || '—'}</p> {/* Muestra la mesa o un guion si no tiene */}
                </div> {/* Cierra el bloque de código y mesa */}
                <StatusBadge status={order.estado} label={ORDER_STATUS_LABEL[order.estado]} /> {/* Muestra el estado con su etiqueta legible */}
              </div> {/* Cierra la fila de cabecera del pedido */}
              <ul className="mt-2 text-sm text-ash"> {/* Lista de productos del pedido */}
                {/* Recorre los items para mostrar cantidad y nombre */}
                {order.items?.map((item) => (
                  <li key={item.id}> {/* Elemento de lista por producto */}
                    {item.cantidad}× {item.nombre} {/* Muestra la cantidad seguida del nombre del producto */}
                  </li> // Cierra el elemento de lista //
                ))} {/* Cierra el mapa de items del pedido */}
              </ul> {/* Cierra la lista de productos */}
              <p className="mt-2 font-semibold">{money(order.total)}</p> {/* Muestra el total formateado como moneda */}
              <button // Inicia el botón para registrar la entrega //
                type="button" // Evita que el botón envíe un formulario //
                onClick={() => deliver(order.id)} // Marca como entregado el pedido actual //
                className="mt-3 rounded-lg bg-rocoto px-3 py-2 text-sm text-white" // Aplica estilo de botón principal //
              > {/* Cierra la etiqueta de apertura del botón */}
                Registrar entrega {/* Texto visible de la acción de entrega */}
              </button> {/* Cierra el botón de registrar entrega */}
            </article> // Cierra la tarjeta del pedido //
          ))} {/* Cierra el mapa de pedidos */}
        </div> {/* Cierra la columna de pedidos */}

        <div> {/* Columna derecha con el estado de las mesas */}
          <h3 className="font-semibold">Mesas</h3> {/* Título de la lista de mesas */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"> {/* Cuadrícula compacta de mesas */}
            {/* Recorre cada mesa para mostrar su número, estado y zona */}
            {tables.map((t) => (
              <div key={t.id} className="rounded-xl border border-stone/50 bg-white/70 p-3 text-center"> {/* Tarjeta compacta de la mesa */}
                <p className="font-display text-2xl">{t.numero}</p> {/* Muestra el número de la mesa */}
                <StatusBadge status={t.estado} label={t.estado} /> {/* Muestra el estado actual de la mesa */}
                <p className="mt-1 text-xs text-ash">{t.zona}</p> {/* Muestra la zona donde está la mesa */}
              </div> // Cierra la tarjeta compacta de la mesa //
            ))} {/* Cierra el mapa de mesas */}
          </div> {/* Cierra la cuadrícula de mesas */}
        </div> {/* Cierra la columna de mesas */}
      </section> {/* Cierra la sección de dos columnas */}
    </div> // Cierra el contenedor principal //
  ); // Cierra el retorno del componente //
} // Cierra el componente Waiter //
