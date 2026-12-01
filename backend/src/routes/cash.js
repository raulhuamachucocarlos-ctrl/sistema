// Cierre de caja: monto inicial, ingresos, egresos y monto final //
const express = require('express'); // Importa Express para definir las rutas HTTP.
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos.
const { authenticate, authorize } = require('../middleware/auth'); // Importa los middleware de autenticación y roles.
const { emitToRole } = require('../socket'); // Importa la emisión de eventos por rol.

const router = express.Router(); // Crea el enrutador de Express.
router.use(authenticate, authorize('admin', 'cajero')); // Exige login y rol admin o cajero en todas las rutas.

// Sesión de caja abierta del cajero actual //
// Define la ruta para obtener la caja abierta del cajero autenticado.
router.get('/session/current', async (req, res) => {
  // Inicia el manejo de errores de la consulta.
  try {
    // Busca la sesión de caja abierta más reciente.
    const { rows } = await pool.query(
      // Consulta SQL: selecciona la sesión abierta; las líneas interiores filtran por cajero y ordenan.
      `SELECT * FROM cash_sessions
       WHERE cajero_id = $1 AND abierta = TRUE
       ORDER BY abierta_en DESC LIMIT 1`,
      [req.user.id] // Pasa el id del cajero como parámetro $1.
    ); // Cierra la consulta de sesión actual.
    if (!rows[0]) return res.json(null); // Devuelve null si no hay caja abierta.

    // Obtiene los movimientos registrados en esa sesión.
    const moves = await pool.query(
      // Consulta SQL: lista los movimientos de la sesión del más reciente al más antiguo.
      `SELECT * FROM cash_movements WHERE session_id = $1 ORDER BY created_at DESC`,
      [rows[0].id] // Pasa el id de la sesión como parámetro.
    ); // Cierra la consulta de movimientos.
    res.json({ ...rows[0], movimientos: moves.rows }); // Responde con la sesión y sus movimientos.
  // Captura errores y responde con fallo interno.
  } catch {
    res.status(500).json({ message: 'Error al obtener sesión de caja' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta.
}); // Cierra la ruta GET /session/current.

// Historial de sesiones / cierres //
// Define la ruta para listar el historial de cierres de caja.
router.get('/sessions', async (_req, res) => {
  // Inicia el manejo de errores del listado.
  try {
    // Consulta el historial de sesiones con el nombre del cajero.
    const { rows } = await pool.query(
      // Consulta SQL: trae sesiones y cajero; las líneas interiores unen tablas, ordenan y limitan.
      `SELECT s.*, u.nombre AS cajero_nombre
       FROM cash_sessions s
       JOIN users u ON u.id = s.cajero_id
       ORDER BY s.abierta_en DESC
       LIMIT 50`
    ); // Cierra la consulta del historial.
    res.json(rows); // Devuelve el historial en formato JSON.
  // Captura errores y responde con fallo interno.
  } catch {
    res.status(500).json({ message: 'Error al listar cierres' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta.
}); // Cierra la ruta GET /sessions.

// Abre caja con monto inicial //
// Define la ruta para abrir una nueva sesión de caja.
router.post('/session/open', async (req, res) => {
  // Inicia el manejo de errores de la apertura.
  try {
    const { monto_inicial = 0, notas } = req.body; // Lee el monto inicial y las notas opcionales.
    // Verifica que el cajero no tenga ya una caja abierta.
    const open = await pool.query(
      // Consulta SQL: busca una sesión abierta del cajero.
      `SELECT id FROM cash_sessions WHERE cajero_id = $1 AND abierta = TRUE LIMIT 1`,
      [req.user.id] // Pasa el id del cajero como parámetro.
    ); // Cierra la consulta de caja abierta.
    // Si ya hay sesión abierta, impide abrir otra.
    if (open.rowCount) {
      return res.status(400).json({ message: 'Ya tienes una caja abierta' }); // Rechaza la apertura con 400.
    } // Cierra la validación de caja duplicada.

    // Inserta la nueva sesión con su monto inicial.
    const { rows } = await pool.query(
      // Consulta SQL: crea la sesión; la línea interior da los valores y el retorno.
      `INSERT INTO cash_sessions (cajero_id, monto_inicial, notas)
       VALUES ($1, $2, $3) RETURNING *`,
      [req.user.id, Number(monto_inicial), notas || null] // Pasa cajero, monto numérico y notas opcionales.
    ); // Cierra la consulta de inserción de sesión.
    emitToRole('cajero', 'cash:opened', rows[0]); // Notifica a los cajeros que se abrió una caja.
    res.status(201).json(rows[0]); // Responde 201 con la sesión creada.
  // Captura errores y responde con fallo interno.
  } catch {
    res.status(500).json({ message: 'Error al abrir caja' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta.
}); // Cierra la ruta POST /session/open.

// Registra ingreso o egreso manual //
// Define la ruta para agregar un movimiento manual a una caja abierta.
router.post('/session/:id/movement', async (req, res) => {
  // Inicia el manejo de errores del movimiento.
  try {
    const { tipo, concepto, monto } = req.body; // Lee tipo, concepto e importe del cuerpo.
    // Valida tipo, concepto y monto antes de registrar.
    if (!['ingreso', 'egreso'].includes(tipo) || !concepto || !monto) {
      return res.status(400).json({ message: 'Movimiento inválido' }); // Rechaza el movimiento con 400.
    } // Cierra la validación del movimiento.

    // Busca la sesión indicada asegurando que siga abierta.
    const session = await pool.query(
      // Consulta SQL: obtiene la sesión abierta por id.
      `SELECT * FROM cash_sessions WHERE id = $1 AND abierta = TRUE`,
      [req.params.id] // Pasa el id de la sesión desde la URL.
    ); // Cierra la consulta de sesión.
    if (!session.rows[0]) return res.status(404).json({ message: 'Caja no abierta' }); // Devuelve 404 si no está abierta.
    // Permite el movimiento solo al dueño de la caja o a un admin.
    if (session.rows[0].cajero_id !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({ message: 'No es tu sesión de caja' }); // Responde 403 si no es su caja.
    } // Cierra la validación de propiedad de la sesión.

    // Inserta el movimiento manual en caja.
    const { rows } = await pool.query(
      // Consulta SQL: guarda el movimiento; la línea interior da los valores y el retorno.
      `INSERT INTO cash_movements (session_id, tipo, concepto, monto)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.params.id, tipo, concepto, Number(monto)] // Pasa sesión, tipo, concepto y monto numérico.
    ); // Cierra la consulta de inserción del movimiento.

    // Actualiza totales de la sesión //
    const field = tipo === 'ingreso' ? 'ingresos' : 'egresos'; // Elige la columna a actualizar según el tipo.
    // Suma el monto al acumulado correspondiente de la sesión.
    await pool.query(
      // Consulta SQL: incrementa dinámicamente ingresos o egresos.
      `UPDATE cash_sessions SET ${field} = ${field} + $1 WHERE id = $2`,
      [Number(monto), req.params.id] // Pasa el importe y el id de la sesión.
    ); // Cierra la actualización de totales.

    res.status(201).json(rows[0]); // Responde 201 con el movimiento creado.
  // Captura errores y responde con fallo interno.
  } catch {
    res.status(500).json({ message: 'Error al registrar movimiento' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta.
}); // Cierra la ruta POST /session/:id/movement.

// Cierra caja calculando diferencia vs monto esperado //
// Define la ruta para cerrar una sesión de caja abierta.
router.post('/session/:id/close', async (req, res) => {
  // Inicia el manejo de errores del cierre.
  try {
    const { monto_final, notas } = req.body; // Lee el monto contado y las notas finales.
    // Busca la sesión abierta que se quiere cerrar.
    const { rows: sessions } = await pool.query(
      // Consulta SQL: selecciona la sesión abierta por id.
      `SELECT * FROM cash_sessions WHERE id = $1 AND abierta = TRUE`,
      [req.params.id] // Pasa el id de la sesión desde la URL.
    ); // Cierra la consulta de sesión a cerrar.
    const session = sessions[0]; // Toma la sesión devuelta por la consulta.
    if (!session) return res.status(404).json({ message: 'Caja no encontrada' }); // Devuelve 404 si no existe.
    // Solo el cajero dueño o un admin puede cerrar la sesión.
    if (session.cajero_id !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({ message: 'No es tu sesión de caja' }); // Responde 403 si no es su caja.
    } // Cierra la validación de propiedad de la sesión.

    // Esperado = inicial + ingresos - egresos //
    // Calcula el monto que debería haber según los movimientos registrados.
    const esperado =
      Number(session.monto_inicial) + Number(session.ingresos) - Number(session.egresos); // Convierte y aplica la fórmula.
    const final = monto_final !== undefined ? Number(monto_final) : esperado; // Usa lo contado o el esperado.
    const diferencia = final - esperado; // Calcula el desfase entre contado y esperado.

    // Cierra la sesión guardando montos, diferencia y notas.
    const { rows } = await pool.query(
      // Consulta SQL: marca la caja cerrada; las líneas interiores guardan datos y filtran por id.
      `UPDATE cash_sessions
       SET abierta = FALSE, cerrada_en = NOW(), monto_final = $1,
           monto_esperado = $2, diferencia = $3, notas = COALESCE($4, notas)
       WHERE id = $5 RETURNING *`,
      [final, esperado, diferencia, notas || null, req.params.id] // Pasa los valores de los marcadores $1 a $5.
    ); // Cierra la consulta de cierre de caja.

    emitToRole('admin', 'cash:closed', rows[0]); // Notifica a los administradores el cierre.
    res.json(rows[0]); // Responde con la sesión cerrada.
  // Captura errores y responde con fallo interno.
  } catch {
    res.status(500).json({ message: 'Error al cerrar caja' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta.
}); // Cierra la ruta POST /session/:id/close.

module.exports = router; // Exporta el router para la aplicación Express.
