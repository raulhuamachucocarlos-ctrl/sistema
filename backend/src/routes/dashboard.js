// Panel principal: resumen de ventas, pedidos y mesas //
const express = require('express'); // Importa Express para definir las rutas HTTP.
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos.
const { authenticate } = require('../middleware/auth'); // Importa el middleware de autenticación.

const router = express.Router(); // Crea el enrutador de Express.
router.use(authenticate); // Exige autenticación en todas las rutas del router.

// KPIs del día para el dashboard administrativo //
// Define la ruta que devuelve los indicadores del panel.
router.get('/summary', async (_req, res) => {
  // Inicia el manejo de errores del panel.
  try {
    // Ventas de hoy //
    // Consulta el total de ingresos y la cantidad de pagos del día.
    const sales = await pool.query(
      // Consulta SQL: suma los pagos de hoy; las líneas interiores cuentan y filtran por fecha actual.
      `SELECT COALESCE(SUM(monto), 0)::NUMERIC AS ingresos_hoy,
              COUNT(*)::INT AS pagos_hoy
       FROM payments
       WHERE created_at::DATE = CURRENT_DATE`
    ); // Cierra la consulta de ventas del día.

    // Pedidos por estado //
    // Cuenta los pedidos de hoy agrupados por estado.
    const orders = await pool.query(
      // Consulta SQL: agrupa por estado; las líneas interiores filtran por fecha y agrupan los resultados.
      `SELECT estado, COUNT(*)::INT AS total
       FROM orders
       WHERE created_at::DATE = CURRENT_DATE
       GROUP BY estado`
    ); // Cierra la consulta de pedidos por estado.

    // Mesas por estado //
    // Cuenta las mesas agrupadas por estado.
    const tables = await pool.query(
      // Consulta SQL: agrupa mesas por estado; las líneas interiores indican tabla y agrupación.
      `SELECT estado, COUNT(*)::INT AS total
       FROM dining_tables
       GROUP BY estado`
    ); // Cierra la consulta de mesas por estado.

    // Últimos pedidos //
    // Obtiene los pedidos más recientes con el número de mesa.
    const recent = await pool.query(
      // Consulta SQL: trae pedidos recientes; las líneas interiores unen mesas, ordenan y limitan a 8.
      `SELECT o.id, o.codigo, o.estado, o.total, o.created_at, t.numero AS mesa_numero
       FROM orders o
       LEFT JOIN dining_tables t ON t.id = o.table_id
       ORDER BY o.created_at DESC
       LIMIT 8`
    ); // Cierra la consulta de últimos pedidos.

    // Promedio de reseñas //
    // Calcula el promedio de las reseñas visibles.
    const reviews = await pool.query(
      // Consulta SQL: promedia y cuenta; las líneas interiores completan la tabla y el filtro de visibilidad.
      `SELECT ROUND(AVG(calificacion)::NUMERIC, 2) AS promedio,
              COUNT(*)::INT AS total
       FROM reviews WHERE visible = TRUE`
    ); // Cierra la consulta de promedio de reseñas.

    // Arma la respuesta JSON con todos los indicadores calculados.
    res.json({
      ventas: sales.rows[0], // Incluye ingresos y pagos del día.
      pedidos_por_estado: orders.rows, // Incluye el conteo de pedidos por estado.
      mesas_por_estado: tables.rows, // Incluye el conteo de mesas por estado.
      pedidos_recientes: recent.rows, // Incluye los últimos pedidos.
      reseñas: reviews.rows[0], // Incluye promedio y total de reseñas.
    }); // Cierra el objeto enviado a res.json.
  // Captura errores y responde con fallo interno.
  } catch (err) {
    console.error(err); // Loguea el error para diagnóstico.
    res.status(500).json({ message: 'Error al cargar el panel' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta.
}); // Cierra la ruta GET /summary.

module.exports = router; // Exporta el router para la aplicación Express.
