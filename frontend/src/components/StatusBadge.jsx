// Badge de estado de pedido o mesa //
const STYLES = { // mapa de clases visuales por estado
  pendiente: 'bg-amber-100 text-amber-900', // estilo ámbar para pendiente
  pagado: 'bg-sky-100 text-sky-900', // estilo azul para pagado
  en_cocina: 'bg-orange-100 text-orange-900', // estilo naranja para en cocina
  listo: 'bg-emerald-100 text-emerald-900', // estilo verde para listo
  entregado: 'bg-stone-200 text-stone-700', // estilo gris para entregado
  cancelado: 'bg-red-100 text-red-800', // estilo rojo para cancelado
  libre: 'bg-emerald-100 text-emerald-900', // estilo verde para mesa libre
  ocupada: 'bg-amber-100 text-amber-900', // estilo ámbar para mesa ocupada
  esperando: 'bg-rocoto/15 text-rocoto', // estilo rocoto para esperando
}; // cierra el mapa de estilos

// declara la insignia que muestra el estado
export default function StatusBadge({ status, label }) {
  // devuelve una etiqueta redondeada con el color correspondiente
  return (
    // dibuja la insignia y aplica las clases calculadas
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES[status] || 'bg-stone-100 text-stone-700'}`}
    > {/* abre la insignia con las clases del estado */}
      {label || status} {/* muestra la etiqueta personalizada o el estado */}
    </span>
    // cierra la insignia
  ); // cierra el retorno
} // cierra StatusBadge
