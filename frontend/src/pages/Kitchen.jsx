// Vista Cocina: recibe pedidos pagados y actualiza estados //
import { useEffect, useState } from 'react'; // Importa los hooks de efecto y estado de React.
import { get, patch } from '../api/client'; // Importa las peticiones GET y PATCH al servidor.
import { ORDER_STATUS_LABEL } from '../utils/roles'; // Importa las etiquetas legibles de estados.
import StatusBadge from '../components/StatusBadge'; // Importa el componente de insignia de estado.
import { useSocket } from '../hooks/useSocket'; // Importa el hook de eventos en vivo.

// Define una función que convierte el tiempo transcurrido en texto HH:MM:SS.
function formatElapsedTime(paidAt, now) {
  const startedAt = Date.parse(paidAt || ''); // Convierte la fecha de pago a milisegundos.
  if (!Number.isFinite(startedAt)) return '—'; // Devuelve guion si la fecha no es válida.

  const elapsedSeconds = Math.max(0, Math.floor((now - startedAt) / 1000)); // Calcula segundos transcurridos sin valores negativos.
  const hours = Math.floor(elapsedSeconds / 3600); // Extrae las horas completas.
  const minutes = Math.floor((elapsedSeconds % 3600) / 60); // Extrae los minutos restantes.
  const seconds = elapsedSeconds % 60; // Extrae los segundos restantes.

  return [hours, minutes, seconds] // Prepara el arreglo de partes del tiempo.
    .map((part) => String(part).padStart(2, '0')) // Rellena cada parte con dos dígitos.
    .join(':'); // Une las partes con dos puntos.
} // Cierra la función formatElapsedTime.

// Declara el componente de cocina y abre su cuerpo.
export default function Kitchen() {
  const [orders, setOrders] = useState([]); // Guarda los pedidos en cola de cocina.
  const [error, setError] = useState(''); // Guarda el mensaje de error de la carga.
  const [now, setNow] = useState(() => Date.now()); // Guarda la hora actual para los cronómetros.

  // Define la consulta de pedidos pagados o ya en cocina.
  async function load() {
    // Prepara el manejo de errores de la consulta.
    try {
      // Solo pedidos pagados o ya en cocina //
      const data = await get('/api/orders?estados=pagado,en_cocina'); // Guarda en data la respuesta de la API.
      setOrders(data); // Actualiza la lista de pedidos en el estado.
    // Captura cualquier fallo al consultar los pedidos.
    } catch (err) {
      setError(err.message); // Muestra el motivo del error.
    } // Cierra el bloque catch.
  } // Cierra la función load.

  // Carga los pedidos una sola vez al montar el componente.
  useEffect(() => {
    load(); // Solicita la cola inicial de pedidos.
  }, []); // Sin dependencias: solo se ejecuta al montar.

  // Crea un temporizador que actualiza la hora cada segundo.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000); // Renueva now cada segundo para el cronómetro.
    return () => window.clearInterval(timer); // Detiene el intervalo al desmontar.
  }, []); // Sin dependencias: configura el intervalo solo al montar.

  // Suscribe la carga a los eventos de cocina, pedidos y pagos.
  useSocket({
    'orders:kitchen': load, // Recarga ante eventos específicos de cocina.
    'orders:updated': load, // Recarga cuando cambia un pedido.
    'payments:created': load, // Recarga cuando se confirma un pago.
  }); // Cierra la suscripción a eventos.

  // Actualiza el estado de un pedido en la API.
  async function updateStatus(id, estado) {
    // Prepara el manejo de errores del cambio de estado.
    try {
      // Compone la URL con el id y envía el nuevo estado.
      await patch(`/api/orders/${id}/estado`, { estado });
      load(); // Vuelve a consultar los pedidos tras el cambio.
    // Captura fallos al actualizar el estado.
    } catch (err) {
      setError(err.message); // Muestra el error del cambio.
    } // Cierra el bloque catch.
  } // Cierra la función updateStatus.

  // Inicia la interfaz del componente.
  return (
    <div className="space-y-6">{/* Contenedor principal con espaciado vertical. */}
      <header>{/* Encabezado con título y descripción. */}
        <h2 className="font-display text-3xl">Cocina</h2>{/* Título de la vista. */}
        <p className="text-ash">Pedidos pagados listos para preparar</p>{/* Describe la cola de trabajo. */}
      </header>{/* Cierra el encabezado. */}

      {error && <p className="text-rocoto">{error}</p>}{/* Muestra el error solo cuando existe. */}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{/* Cuadrícula de tarjetas de pedido. */}
        {/* Aviso cuando la cola de cocina está vacía. */}
        {orders.length === 0 && (
          <p className="text-ash">No hay pedidos en cola de cocina</p>
          // Texto del aviso de cola vacía.
        )}{/* Cierra el aviso de cola vacía. */}
        {/* Dibuja una tarjeta por cada pedido recibido. */}
        {orders.map((order) => (
          <article key={order.id} className="rounded-2xl border border-stone/50 bg-white/80 p-4">{/* Tarjeta del pedido con clave única. */}
            <div className="flex items-start justify-between gap-2">{/* Cabecera con datos e insignia de estado. */}
              <div>{/* Bloque de datos principales del pedido. */}
                <p className="font-display text-xl">{order.codigo}</p>{/* Código visible del pedido. */}
                <p className="text-sm text-ash">Mesa {order.mesa_numero || '—'}</p>{/* Número de mesa, o guion. */}
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ash">{/* Etiqueta del cronómetro. */}
                  Tiempo desde el pago{/* Texto de la etiqueta del tiempo. */}
                </p>{/* Cierra la etiqueta del cronómetro. */}
                {/* Muestra el tiempo transcurrido desde el pago. */}
                <p
                  // Aplica tipografía de mono y color destacado.
                  className="font-mono text-lg font-bold text-volcan"
                  // Marca el elemento como temporizador.
                  role="timer"
                  // Etiqueta accesible del temporizador.
                  aria-label="Tiempo transcurrido desde el pago"
                >{/* Cierra la apertura del temporizador. */}
                  {formatElapsedTime(order.paid_at, now)}{/* Tiempo calculado en formato HH:MM:SS. */}
                </p>{/* Cierra el temporizador. */}
              </div>{/* Cierra los datos principales del pedido. */}
              <StatusBadge status={order.estado} label={ORDER_STATUS_LABEL[order.estado]} />{/* Insignia con el estado legible. */}
            </div>{/* Cierra la cabecera del pedido. */}

            <ul className="mt-3 space-y-1 border-t border-stone/40 pt-3 text-sm">{/* Lista de productos del pedido. */}
              {/* Recorre los productos del pedido. */}
              {order.items?.map((item) => (
                <li key={item.id} className="flex justify-between">{/* Fila del producto con clave única. */}
                  <span>{/* Cantidad y nombre del producto. */}
                    {item.cantidad}× {item.nombre}{/* Cantidad por nombre del producto. */}
                  </span>{/* Cierra la descripción del producto. */}
                </li>
                // Cierra la fila del producto.
              ))}{/* Cierra el mapeo de productos. */}
            </ul>{/* Cierra la lista de productos. */}

            <div className="mt-4 flex flex-wrap gap-2">{/* Contenedor de acciones del pedido. */}
              {/* Muestra y abre el botón para tomar pedidos recién pagados. */}
              {order.estado === 'pagado' && (
                <button
                  // Define el botón como tipo botón, sin envío de formulario.
                  type="button"
                  // Pasa el pedido al estado de cocina.
                  onClick={() => updateStatus(order.id, 'en_cocina')}
                  // Aplica estilos al botón de tomar pedido.
                  className="rounded-lg bg-volcan px-3 py-2 text-sm text-sillar"
                >{/* Cierra la apertura del botón de tomar pedido. */}
                  Tomar pedido{/* Texto del botón para tomar el pedido. */}
                </button>
                // Cierra el botón de tomar pedido.
              )}{/* Cierra la acción de tomar pedido. */}
              {/* Muestra y abre el botón para marcar listos los pedidos en cocina. */}
              {order.estado === 'en_cocina' && (
                <button
                  // Define el botón como tipo botón, sin envío de formulario.
                  type="button"
                  // Cambia el pedido al estado listo.
                  onClick={() => updateStatus(order.id, 'listo')}
                  // Aplica estilos al botón de pedido listo.
                  className="rounded-lg bg-rocoto px-3 py-2 text-sm text-white"
                >{/* Cierra la apertura del botón de pedido listo. */}
                  Marcar listo{/* Texto del botón de pedido listo. */}
                </button>
                // Cierra el botón de pedido listo.
              )}{/* Cierra la acción de marcar listo. */}
            </div>{/* Cierra el contenedor de acciones. */}
          </article>
          // Cierra la tarjeta del pedido.
        ))}{/* Cierra el mapeo de pedidos. */}
      </div>{/* Cierra la cuadrícula de pedidos. */}
    </div>
    // Cierra el contenedor principal.
  ); // Cierra el retorno del componente.
} // Cierra la función Kitchen.
