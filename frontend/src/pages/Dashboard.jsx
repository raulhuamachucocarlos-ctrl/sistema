// Panel principal: resumen de ventas, mesas y reseñas //
import { useEffect, useState } from 'react'; // Importa los hooks de efecto y estado de React.
import { get } from '../api/client'; // Importa la función GET del cliente API.
import { money } from '../utils/roles'; // Importa el formateador de montos.
import { useSocket } from '../hooks/useSocket'; // Importa el hook de eventos en vivo.

// Declara el componente del panel principal y abre su cuerpo.
export default function Dashboard() {
  const [data, setData] = useState(null); // Guarda el resumen devuelto por la API.
  const [error, setError] = useState(''); // Guarda el mensaje de error de la carga.

  // Define la consulta del resumen del panel.
  async function load() {
    // Prepara el manejo de errores de la consulta.
    try {
      setData(await get('/api/dashboard/summary')); // Pide el resumen y lo guarda en el estado.
    // Captura cualquier fallo al cargar el resumen.
    } catch (err) {
      setError(err.message); // Muestra el motivo del error.
    } // Cierra el bloque catch.
  } // Cierra la función load.

  // Carga el resumen una sola vez al montar el componente.
  useEffect(() => {
    load(); // Solicita los datos iniciales.
  }, []); // Sin dependencias: solo se ejecuta al montar.

  // Actualiza KPIs cuando llegan eventos en vivo //
  // Suscribe la recarga a los eventos de pedidos, pagos y mesas.
  useSocket({
    'orders:updated': load, // Recarga cuando cambia un pedido.
    'orders:created': load, // Recarga cuando se crea un pedido.
    'payments:created': load, // Recarga cuando se registra un pago.
    'tables:updated': load, // Recarga cuando cambia una mesa.
  }); // Cierra la suscripción a eventos.

  if (error) return <p className="text-rocoto">{error}</p>; // Muestra el error y detiene el renderizado.
  if (!data) return <p className="text-ash">Cargando panel...</p>; // Muestra aviso mientras no lleguen los datos.

  // Convierte el arreglo de mesas en un mapa por estado.
  const mesaMap = Object.fromEntries(
    (data.mesas_por_estado || []).map((m) => [m.estado, m.total]) // Genera pares estado y total.
  ); // Cierra la conversión del mapa.

  // Inicia la interfaz del panel.
  return (
    <div className="space-y-6">{/* Contenedor principal con espaciado vertical. */}
      <header>{/* Encabezado con título y descripción. */}
        <h2 className="font-display text-3xl">Panel principal</h2>{/* Título del panel. */}
        <p className="text-ash">Resumen de ventas, mesas y reseñas</p>{/* Describe el contenido del panel. */}
      </header>{/* Cierra el encabezado. */}

      {/* Tarjetas KPI */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{/* Cuadrícula de indicadores. */}
        <Kpi title="Ingresos hoy" value={money(data.ventas.ingresos_hoy)} />{/* Ingresos del día formateados. */}
        <Kpi title="Pagos hoy" value={data.ventas.pagos_hoy} />{/* Cantidad de pagos del día. */}
        <Kpi title="Mesas libres" value={mesaMap.libre || 0} />{/* Mesas disponibles, o cero. */}
        {/* Tarjeta con la calificación y el total de reseñas. */}
        <Kpi
          // Etiqueta de la tarjeta de calificación.
          title="Calificación"
          // Muestra el promedio con una estrella, o un guion si no hay reseñas.
          value={`${data.reseñas.promedio || '—'} ★`}
          // Muestra cuántas reseñas se contabilizaron.
          hint={`${data.reseñas.total || 0} reseñas`}
        />{/* Cierra la tarjeta de calificación. */}
      </section>{/* Cierra la cuadrícula de KPI. */}

    </div>
    // Cierra el contenedor principal.
  ); // Cierra el retorno del componente.
} // Cierra la función Dashboard.

// Define el componente reutilizable de tarjeta de indicador.
function Kpi({ title, value, hint }) {
  // Comienza la interfaz de la tarjeta.
  return (
    <div className="rounded-2xl border border-stone/50 bg-white/70 p-4">{/* Tarjeta con borde y fondo claro. */}
      <p className="text-sm text-ash">{title}</p>{/* Etiqueta del indicador. */}
      <p className="mt-1 font-display text-3xl">{value}</p>{/* Valor principal del indicador. */}
      {hint && <p className="mt-1 text-xs text-ash">{hint}</p>}{/* Texto auxiliar solo si existe. */}
    </div>
    // Cierra la tarjeta del indicador.
  ); // Cierra el retorno de Kpi.
} // Cierra la función Kpi.
