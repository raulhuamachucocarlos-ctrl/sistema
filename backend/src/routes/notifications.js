// Notificaciones persistentes del personal //
const express = require('express'); // Carga Express para definir las rutas de notificaciones.
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos.
const { authenticate } = require('../middleware/auth'); // Obtiene el middleware de autenticación.

const router = express.Router(); // Crea un enrutador específico para notificaciones.
router.use(authenticate); // Requiere autenticación en todas las rutas.

// Lista notificaciones del usuario o de su rol //
// Define el GET '/' que devuelve notificaciones relevantes para el usuario.
router.get('/', async (req, res) => {
  // Prepara la consulta para manejar errores de base de datos.
  try {
    // Ejecuta la consulta de notificaciones con el usuario y rol actuales.
    const { rows } = await pool.query(
      // Selecciona avisos dirigidos al usuario, a su rol o a todos.
      // Incluye notificaciones globales sin usuario ni rol de destino.
      // Ordena por fecha de creación descendente para mostrar primero las recientes.
      // Limita el resultado a las 50 notificaciones más recientes.
      `SELECT * FROM notifications
       WHERE user_id = $1 OR rol_destino = $2 OR (user_id IS NULL AND rol_destino IS NULL)
       ORDER BY created_at DESC
       LIMIT 50`,
      // Sustituye los marcadores por el id y el rol del usuario autenticado.
      [req.user.id, req.user.rol]
    ); // cierra la consulta y guarda las notificaciones en rows.
    res.json(rows); // Responde con la lista de notificaciones encontradas.
  // Captura errores al listar notificaciones.
  } catch {
    res.status(500).json({ message: 'Error al listar notificaciones' }); // Devuelve error 500 si falla el listado.
  } // cierra el bloque try/catch del listado.
}); // cierra el registro de la ruta GET '/'.

// Marca una notificación como leída //
// Define el PATCH '/:id/read' para marcar un aviso concreto.
router.patch('/:id/read', async (req, res) => {
  // Aísla errores durante la actualización de la notificación.
  try {
    // Ejecuta el cambio de estado a leída y devuelve la fila actualizada.
    const { rows } = await pool.query(
      // Cambia el campo leida a verdadero y retorna la notificación modificada.
      `UPDATE notifications SET leida = TRUE WHERE id = $1 RETURNING *`,
      // Usa el identificador recibido en la ruta como parámetro $1.
      [req.params.id]
    ); // cierra la actualización y conserva la fila resultante.
    if (!rows[0]) return res.status(404).json({ message: 'Notificación no encontrada' }); // Responde 404 si no existe el aviso.
    res.json(rows[0]); // Devuelve la notificación ya marcada como leída.
  // Captura errores al marcar la notificación.
  } catch {
    res.status(500).json({ message: 'Error al marcar notificación' }); // Informa error 500 al fallar.
  } // cierra el bloque try/catch de la actualización.
}); // cierra el registro de la ruta '/:id/read'.

// Marca todas como leídas para el usuario/rol actual //
// Define el POST '/read-all' para marcar en bloque las notificaciones pendientes.
router.post('/read-all', async (req, res) => {
  // Prepara la actualización masiva frente a errores.
  try {
    // Ejecuta la actualización de todas las notificaciones no leídas del usuario.
    await pool.query(
      // Cambia a leídas las notificaciones del usuario o de su rol que estén pendientes.
      // Restringe el cambio a los avisos dirigidos al usuario o rol actuales.
      `UPDATE notifications SET leida = TRUE
       WHERE (user_id = $1 OR rol_destino = $2) AND leida = FALSE`,
      // Pasa el id y el rol del usuario a los marcadores $1 y $2.
      [req.user.id, req.user.rol]
    ); // cierra la actualización masiva de notificaciones.
    res.json({ message: 'Notificaciones marcadas como leídas' }); // Confirma que se marcaron todas como leídas.
  // Captura errores durante la actualización en bloque.
  } catch {
    res.status(500).json({ message: 'Error al actualizar notificaciones' }); // Informa error 500 al fallar.
  } // cierra el bloque try/catch de la actualización masiva.
}); // cierra el registro de la ruta '/read-all'.

module.exports = router; // Exporta el enrutador para integrarlo en la aplicación.
