// Reportes: ventas, ingresos y platos más vendidos //
const express = require('express'); // Carga Express para construir el enrutador de reportes.
const pool = require('../db/pool'); // Importa el pool predeterminado de conexiones.
const { authenticate, authorize } = require('../middleware/auth'); // Obtiene los middlewares de acceso.

// Crea un enrutador de reportes permitiendo inyectar otra conexión en pruebas.
function createReportsRouter({ database = pool } = {}) {
const router = express.Router(); // Construye el enrutador dentro de la fábrica.
router.use(authenticate, authorize('admin', 'cajero')); // Exige sesión y rol de admin o cajero.

// Ventas diarias del rango solicitado (por defecto últimos 14 días) //
// Define el GET '/sales' con el número de días solicitado.
router.get('/sales', async (req, res) => {
  // Prepara la consulta para capturar errores de base de datos.
  try {
    // Limita el rango pedido a un máximo de 90 días, con 14 por defecto.
    const days = Math.min(Number(req.query.days) || 14, 90);
    // Ejecuta la consulta de ventas diarias usando la base inyectada.
    const { rows } = await database.query(
      // Cuenta los pedidos y suma sus ingresos agrupados por día.
      // Utiliza la fecha de creación del pago como día del reporte.
      // Devuelve cero cuando un día no registra montos acumulados.
      // Los pagos son la tabla de origen de las ventas.
      // Filtra los pagos dentro del intervalo de días solicitado.
      // Construye el intervalo a partir del parámetro entero de días.
      // Agrupa por fecha y ordena los resultados cronológicamente.
      `SELECT DATE(created_at) AS fecha,
               COUNT(*)::INT AS pedidos,
               COALESCE(SUM(monto), 0)::NUMERIC AS ingresos
        FROM payments
        WHERE created_at >= CURRENT_DATE - ($1::INT || ' days')::INTERVAL
        GROUP BY DATE(created_at)
        ORDER BY fecha`,
      // Pasa el número de días calculado al marcador $1.
      [days]
    ); // cierra la consulta de ventas y guarda las filas.
    res.json(rows); // Responde con el arreglo de ventas por día.
  // Captura errores al generar el reporte de ventas.
  } catch {
    res.status(500).json({ message: 'Error al generar reporte de ventas' }); // Devuelve error 500 si falla el reporte.
  } // cierra el bloque try/catch de ventas.
}); // cierra el registro de la ruta '/sales'.

// Ingresos agrupados por método de pago //
// Define el GET '/by-method' sin parámetros de entrada.
router.get('/by-method', async (_req, res) => {
  // Aísla errores durante la consulta de métodos de pago.
  try {
    // Ejecuta la consulta de totales por método de pago.
    const { rows } = await database.query(
      // Cuenta los pagos y suma sus montos agrupados por método.
      // Lee los registros desde la tabla de pagos.
      // Agrupa por método para obtener un total por cada uno.
      // Ordena de mayor a menor según el total recaudado.
      `SELECT metodo, COUNT(*)::INT AS cantidad, COALESCE(SUM(monto), 0)::NUMERIC AS total
       FROM payments
       GROUP BY metodo
       ORDER BY total DESC`
    ); // cierra la consulta de métodos de pago.
    res.json(rows); // Responde con los ingresos agrupados por método.
  // Captura errores al reportar métodos de pago.
  } catch {
    res.status(500).json({ message: 'Error al reportar métodos de pago' }); // Informa error 500 al fallar.
  } // cierra el bloque try/catch de métodos de pago.
}); // cierra el registro de la ruta '/by-method'.

// Top de platos más vendidos //
// Define el GET '/top-products' con un límite configurable.
router.get('/top-products', async (req, res) => {
  // Prepara la consulta del ranking frente a errores.
  try {
    // Limita el ranking a 50 productos, con 10 por defecto.
    const limit = Math.min(Number(req.query.limit) || 10, 50);
    // Ejecuta la consulta de platos más vendidos con el límite calculado.
    const { rows } = await database.query(
      // Muestra el nombre del producto y suma las unidades vendidas.
      // Totaliza los subtotales como ingresos de cada plato.
      // Los items de pedido son el origen de las ventas.
      // Une cada item con su pedido para consultar el estado.
      // Considera solo pedidos pagados, en cocina, listos o entregados.
      // Exige que el pedido tenga al menos un pago registrado.
      // Agrupa las ventas por nombre de producto.
      // Ordena por unidades vendidas de mayor a menor.
      // Aplica el límite recibido como parámetro $1.
      `SELECT oi.nombre,
               SUM(oi.cantidad)::INT AS unidades,
               COALESCE(SUM(oi.subtotal), 0)::NUMERIC AS ingresos
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE o.estado IN ('pagado', 'en_cocina', 'listo', 'entregado')
          AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id)
        GROUP BY oi.nombre
        ORDER BY unidades DESC
        LIMIT $1`,
      // Pasa el límite calculado al marcador $1.
      [limit]
    ); // cierra la consulta del ranking y guarda las filas.
    res.json(rows); // Responde con el listado de platos más vendidos.
  // Captura errores al generar el top de productos.
  } catch {
    res.status(500).json({ message: 'Error al reportar platos más vendidos' }); // Informa error 500 al fallar el ranking.
  } // cierra el bloque try/catch del ranking.
}); // cierra el registro de la ruta '/top-products'.

return router; // Devuelve el enrutador configurado desde la fábrica.
} // cierra la función createReportsRouter.

const router = createReportsRouter(); // Crea la instancia principal del enrutador de reportes.
router.createReportsRouter = createReportsRouter; // Expone la fábrica para crear enrutadores personalizados.

module.exports = router; // Exporta el enrutador principal con la fábrica adjunta.
