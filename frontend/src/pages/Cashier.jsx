// Vista Caja: pagos, Yape, tarjetas, boletas/facturas e historial //
import { useEffect, useState } from 'react'; // Importa los hooks de efecto y estado de React.
import { get } from '../api/client'; // Importa la función GET del cliente API.
import { money } from '../utils/roles'; // Importa el formateador de montos.
import { useSocket } from '../hooks/useSocket'; // Importa el hook de eventos en vivo.

// Declara el componente de caja y abre su cuerpo.
export default function Cashier() {
  const [payments, setPayments] = useState([]); // Guarda la lista de pagos consultados.
  const [filter, setFilter] = useState({ metodo: '', documento: '' }); // Guarda los filtros de método y documento.
  const [error, setError] = useState(''); // Guarda el mensaje de error de la consulta.

  // Define la carga de pagos aplicando los filtros vigentes.
  async function load() {
    // Prepara el manejo de errores de la consulta.
    try {
      // Inicia la petición GET que se completará con la URL construida abajo.
      const pays = await get(
        // Construye la URL con los filtros; las dos líneas siguientes calculan los parámetros.
        `/api/payments?${new URLSearchParams(
          Object.fromEntries(Object.entries(filter).filter(([, v]) => v))
        )}`
      ); // Cierra la llamada get y la URL con sus parámetros.
      setPayments(pays); // Guarda los pagos recibidos en el estado.
    // Captura cualquier fallo al consultar los pagos.
    } catch (err) {
      setError(err.message); // Muestra el motivo del error.
    } // Cierra el bloque catch.
  } // Cierra la función load.

  // Recarga los pagos cuando cambia alguno de los filtros.
  useEffect(() => {
    load(); // Ejecuta la consulta con los filtros actuales.
  }, [filter.metodo, filter.documento]); // Depende del método y del documento elegidos.

  // Suscribe la carga al evento de creación de pagos.
  useSocket({
    'payments:created': load, // Recarga la lista cuando llega un pago nuevo.
  }); // Cierra la suscripción a eventos.

  // Inicia la interfaz del componente.
  return (
    <div className="space-y-6">{/* Contenedor principal con espaciado vertical. */}
      <header>{/* Encabezado con título y descripción. */}
        <h2 className="font-display text-3xl">Caja</h2>{/* Título de la vista. */}
        <p className="text-ash">Pagos confirmados, comprobantes e historial de ventas</p>{/* Describe el contenido de la pantalla. */}
      </header>{/* Cierra el encabezado. */}

      {error && <p className="text-rocoto">{error}</p>}{/* Muestra el error solo cuando existe. */}

      <section className="space-y-4">{/* Agrupa el historial de ventas. */}
        {/* Historial */}
        <div className="rounded-2xl border border-stone/50 bg-white/80 p-4">{/* Tarjeta del historial de pagos. */}
          <div className="flex flex-wrap items-center justify-between gap-2">{/* Cabecera con título y filtros. */}
            <h3 className="font-semibold">Historial de ventas</h3>{/* Título de la lista. */}
            <div className="flex gap-2">{/* Contenedor de los selectores de filtro. */}
              {/* Abre el filtro por método de pago. */}
              <select
                // Vincula el método elegido al filtro.
                value={filter.metodo}
                // Actualiza el método conservando el documento.
                onChange={(e) => setFilter({ ...filter, metodo: e.target.value })}
                // Aplica estilos compactos al selector.
                className="rounded-lg border border-stone px-2 py-1 text-sm"
              >{/* Cierra la apertura del selector de método. */}
                <option value="">Método</option>{/* Opción que no filtra por método. */}
                <option value="efectivo">Efectivo</option>{/* Filtra pagos en efectivo. */}
                <option value="yape">Yape</option>{/* Filtra pagos con Yape. */}
                <option value="tarjeta">Tarjeta</option>{/* Filtra pagos con tarjeta. */}
              </select>{/* Cierra el selector de método. */}
              {/* Abre el filtro por tipo de documento. */}
              <select
                // Vincula el documento elegido al filtro.
                value={filter.documento}
                // Actualiza el documento conservando el método.
                onChange={(e) => setFilter({ ...filter, documento: e.target.value })}
                // Aplica estilos compactos al selector.
                className="rounded-lg border border-stone px-2 py-1 text-sm"
              >{/* Cierra la apertura del selector de documento. */}
                <option value="">Documento</option>{/* Opción que no filtra por documento. */}
                <option value="boleta">Boleta</option>{/* Filtra boletas. */}
                <option value="factura">Factura</option>{/* Filtra facturas. */}
              </select>{/* Cierra el selector de documento. */}
            </div>{/* Cierra el contenedor de filtros. */}
          </div>{/* Cierra la cabecera del historial. */}

          <ul className="mt-3 max-h-[32rem] space-y-2 overflow-y-auto">{/* Lista desplazable de pagos. */}
            {/* Recorre cada pago confirmado. */}
            {payments.map((p) => (
              <li key={p.id} className="rounded-xl border border-stone/30 px-3 py-2 text-sm">{/* Tarjeta de pago con clave única. */}
                <div className="flex justify-between gap-2">{/* Fila con código y monto del pedido. */}
                  <span className="font-medium">{p.pedido_codigo}</span>{/* Código del pedido pagado. */}
                  <span className="font-semibold">{money(p.monto)}</span>{/* Monto del pago formateado. */}
                </div>{/* Cierra la fila de código y monto. */}
                <p className="text-ash">{/* Detalle del comprobante de pago. */}
                  {p.metodo} · {p.documento.toUpperCase()} {p.serie}-{p.numero}{/* Método, documento y numeración. */}
                </p>{/* Cierra el detalle del comprobante. */}
                <p className="text-xs text-ash">{new Date(p.created_at).toLocaleString('es-PE')}</p>{/* Fecha de creación en formato local. */}
              </li>
              // Cierra la tarjeta del pago.
            ))}{/* Cierra el mapeo de pagos. */}
          </ul>{/* Cierra la lista de pagos. */}
        </div>{/* Cierra la tarjeta del historial. */}
      </section>{/* Cierra la sección del historial. */}
    </div>
    // Cierra el contenedor principal.
  ); // Cierra el retorno del componente.
} // Cierra la función Cashier.
