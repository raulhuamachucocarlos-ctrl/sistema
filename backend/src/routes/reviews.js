// Reseñas: comentarios y calificaciones de clientes //
const express = require('express'); // Carga Express para definir las rutas del módulo.
const pool = require('../db/pool'); // Importa el pool de conexiones con PostgreSQL.
const { authenticate, authorize } = require('../middleware/auth'); // Obtiene los middlewares de autenticación y autorización.

const router = express.Router(); // Crea un enrutador independiente para las reseñas.
router.use(authenticate); // Exige autenticación en todas las rutas del enrutador.

// Lista reseñas visibles (o todas si es admin) //
// Define la ruta GET '/' que lista reseñas según el rol del solicitante.
router.get('/', async (req, res) => {
  // Prepara un bloque protegido contra errores de consulta.
  try {
    // Determina si se filtran únicamente las reseñas visibles.
    const onlyVisible = req.user.rol !== 'admin';
    // Ejecuta la consulta de reseñas en la base de datos.
    const { rows } = await pool.query(
      // Selecciona cada reseña junto con el nombre de su producto.
      // Enlaza la reseña con el producto usando el identificador común.
      // Añade el filtro de visibilidad solo para usuarios no administradores.
      // Ordena por fecha descendente y limita el resultado a 200 filas.
      `SELECT r.*, p.nombre AS producto_nombre
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       ${onlyVisible ? 'WHERE r.visible = TRUE' : ''}
       ORDER BY r.created_at DESC
       LIMIT 200`
    ); // cierra la llamada a pool.query y conserva las filas en rows.
    res.json(rows); // Responde con el arreglo de reseñas obtenidas.
  // Captura cualquier fallo de la consulta para responder de forma controlada.
  } catch {
    res.status(500).json({ message: 'Error al listar reseñas' }); // Devuelve error 500 al fallar el listado.
  } // cierra el bloque try/catch de la ruta.
}); // cierra el registro de la ruta GET '/'.

// Resumen de calificaciones (promedio y totales) //
// Define el GET '/summary' que devuelve métricas de reseñas visibles.
router.get('/summary', async (_req, res) => {
  // Aísla errores durante el cálculo del resumen.
  try {
    // Ejecuta la agregación de calificaciones en la base de datos.
    const { rows } = await pool.query(
      // Cuenta el total de reseñas visibles y calcula su promedio con dos decimales.
      // Cuenta cuántas reseñas tienen cada calificación, de cinco a uno.
      // El filtro por calificación se aplica dentro de cada conteo agregado.
      // La condición final restringe el cálculo a reseñas visibles.
      `SELECT
         COUNT(*)::INT AS total,
         ROUND(AVG(calificacion)::NUMERIC, 2) AS promedio,
         COUNT(*) FILTER (WHERE calificacion = 5)::INT AS cinco,
         COUNT(*) FILTER (WHERE calificacion = 4)::INT AS cuatro,
         COUNT(*) FILTER (WHERE calificacion = 3)::INT AS tres,
         COUNT(*) FILTER (WHERE calificacion = 2)::INT AS dos,
         COUNT(*) FILTER (WHERE calificacion = 1)::INT AS uno
       FROM reviews WHERE visible = TRUE`
    ); // cierra la consulta del resumen y guarda la fila resultante.
    res.json(rows[0]); // Responde con la única fila de métricas calculadas.
  // Captura errores al generar el resumen de calificaciones.
  } catch {
    res.status(500).json({ message: 'Error al obtener resumen de reseñas' }); // Informa error 500 si falla el resumen.
  } // cierra el bloque try/catch del resumen.
}); // cierra el registro de la ruta '/summary'.

// Muestra u oculta una reseña (moderación) //
// Define el PATCH '/:id/visibility' restringido a administradores.
router.patch('/:id/visibility', authorize('admin'), async (req, res) => {
  // Prepara el bloque de actualización frente a errores.
  try {
    // Lee del cuerpo el nuevo valor de visibilidad solicitado.
    const { visible } = req.body;
    // Actualiza la reseña indicada y ejecuta la sentencia con sus parámetros.
    const { rows } = await pool.query(
      // Cambia el campo visible por el valor booleano recibido y devuelve la fila.
      `UPDATE reviews SET visible = $1 WHERE id = $2 RETURNING *`,
      // Convierte visible a booleano y usa el id de la ruta como segundo parámetro.
      [Boolean(visible), req.params.id]
    ); // cierra la actualización y conserva la fila modificada.
    if (!rows[0]) return res.status(404).json({ message: 'Reseña no encontrada' }); // Responde 404 si no existe la reseña.
    res.json(rows[0]); // Devuelve la reseña ya actualizada.
  // Captura errores durante la moderación de la reseña.
  } catch {
    res.status(500).json({ message: 'Error al actualizar reseña' }); // Informa error 500 al fallar la actualización.
  } // cierra el bloque try/catch de la moderación.
}); // cierra el registro de la ruta de visibilidad.

module.exports = router; // Exporta el enrutador para usarlo desde la aplicación principal.
