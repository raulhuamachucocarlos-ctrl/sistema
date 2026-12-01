// Pagos confirmados: Yape, tarjeta, efectivo, boletas y facturas //
const express = require('express'); // Importa Express para definir las rutas HTTP.
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos.
const { authenticate, authorize } = require('../middleware/auth'); // Importa los middleware de autenticación y autorización.
// Importa las funciones de emisión de eventos en tiempo real.
const {
  emitToStaff, // Envía eventos a todo el personal.
  emitToRole, // Envía eventos a un rol concreto.
  emitToOrderTracking, // Envía eventos al seguimiento del pedido.
} = require('../socket'); // Cierra la importación del módulo de socket.

// Crea el router de pagos permitiendo inyectar dependencias en pruebas.
function createPaymentsRouter({
  database = pool, // Usa el pool real salvo que se inyecte otro.
  emitToStaffFn = emitToStaff, // Permite sustituir el emisor de eventos al personal.
  emitToRoleFn = emitToRole, // Permite sustituir el emisor por rol.
  emitToOrderTrackingFn = emitToOrderTracking, // Permite sustituir el emisor de seguimiento.
} = {}) { // Cierra la desestructuración y abre el cuerpo de la fábrica.
  const router = express.Router(); // Crea el enrutador de Express.
  router.use(authenticate); // Exige autenticación en todas las rutas del router.

// Historial de pagos con filtros //
  // Define la ruta GET para listar pagos, restringida a admin y cajero.
  router.get('/', authorize('admin', 'cajero'), async (req, res) => {
  // Inicia el manejo de errores de la consulta de pagos.
  try {
    const { metodo, documento, from, to } = req.query; // Lee los filtros opcionales de la URL.
    const clauses = []; // Acumula condiciones SQL según los filtros.
    const values = []; // Acumula los valores parametrizados de esas condiciones.
    let i = 1; // Numera los marcadores $1, $2, etc.

    if (metodo) { clauses.push(`p.metodo = $${i++}`); values.push(metodo); } // Filtra por método de pago.
    if (documento) { clauses.push(`p.documento = $${i++}`); values.push(documento); } // Filtra por tipo de comprobante.
    if (from) { clauses.push(`p.created_at >= $${i++}`); values.push(from); } // Filtra desde la fecha indicada.
    if (to) { clauses.push(`p.created_at <= $${i++}`); values.push(to); } // Filtra hasta la fecha indicada.

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''; // Arma WHERE solo si hay filtros.
    // Ejecuta la consulta parametrizada del historial de pagos.
    const { rows } = await database.query(
      // Consulta SQL: trae pagos con pedido y cajero; las líneas interiores aplican JOIN, filtro, orden y límite.
      `SELECT p.*, o.codigo AS pedido_codigo, u.nombre AS cajero_nombre
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       LEFT JOIN users u ON u.id = p.cajero_id
       ${where}
       ORDER BY p.created_at DESC
       LIMIT 300`,
      values // Pasa los valores de los filtros como parámetros.
    ); // Cierra la llamada a database.query.
    res.json(rows); // Devuelve el historial en formato JSON.
  // Captura errores de consulta y responde con fallo interno.
  } catch {
    res.status(500).json({ message: 'Error al listar pagos' }); // Responde 500 con mensaje descriptivo.
  } // Cierra el bloque try/catch de la ruta GET.
  }); // Cierra la definición de la ruta GET /.

// Registra un pago y envía el pedido a cocina //
  // Define la ruta POST para registrar un pago y avisar a cocina.
  router.post('/', authorize('admin', 'cajero'), async (req, res) => {
  let client; // Guardará la conexión usada en la transacción.
  let transactionOpen = false; // Indica si hay una transacción pendiente de cierre.
  // Inicia el manejo de errores del registro de pago.
  try {
    const { // Extrae del cuerpo los datos del pago y del comprobante.
      order_id, // Identificador del pedido a pagar.
      metodo, // Método de pago utilizado.
      documento = 'boleta', // Tipo de comprobante, boleta por defecto.
      monto, // Importe declarado por el cajero.
      referencia, // Referencia opcional del pago.
      cliente_nombre, // Nombre opcional del cliente.
      cliente_documento, // Documento opcional del cliente.
      serie, // Serie opcional del comprobante.
      numero, // Número opcional del comprobante.
    } = req.body; // Cierra la desestructuración leyendo el cuerpo de la petición.

    // Normaliza el monto a cadena para validarlo con precisión.
    const amount =
      typeof monto === 'number' && Number.isFinite(monto) ? String(monto) : monto; // Convierte números finitos a texto.
    // Valida que los datos obligatorios del pago sean correctos.
    if (
      // Requiere el identificador del pedido.
      !order_id ||
      // Requiere el método de pago.
      !metodo ||
      // El importe debe ser una cadena.
      typeof amount !== 'string' ||
      // El importe debe tener hasta 8 enteros y 2 decimales.
      !/^\d{1,8}(?:\.\d{1,2})?$/.test(amount)
      // Cierra la condición y abre el bloque de rechazo.
    ) {
      return res.status(400).json({ message: 'Datos de pago inválidos' }); // Rechaza la petición con 400.
    } // Cierra la validación de datos del pago.

    client = await database.connect(); // Obtiene una conexión del pool.
    await client.query('BEGIN'); // Inicia la transacción para mantener consistencia.
    transactionOpen = true; // Marca que hay una transacción activa.
    // Bloquea el pedido para evitar pagos simultáneos.
    const { rows: orders } = await client.query(
      'SELECT * FROM orders WHERE id = $1 FOR UPDATE', // Consulta SQL: selecciona y bloquea el pedido.
      [order_id] // Pasa el id del pedido como parámetro $1.
    ); // Cierra la consulta de bloqueo del pedido.
    const order = orders[0]; // Toma el pedido devuelto por la consulta.
    // Verifica que el pedido exista antes de continuar.
    if (!order) {
      await client.query('ROLLBACK'); // Deshace la transacción porque no hay pedido.
      transactionOpen = false; // Indica que ya no hay transacción abierta.
      return res.status(404).json({ message: 'Pedido no encontrado' }); // Responde 404 al cliente.
    } // Cierra la comprobación de existencia del pedido.
    // Solo se paga un pedido pendiente //
    // Compara el estado actual con 'pendiente' antes de aceptar el pago.
    if (order.estado !== 'pendiente') {
      await client.query('ROLLBACK'); // Deshace la transacción por estado inválido.
      transactionOpen = false; // Marca la transacción como cerrada.
      return res.status(400).json({ message: 'El pedido ya fue pagado o no admite pago' }); // Responde 400.
    } // Cierra la validación de estado del pedido.

    // Comprueba que no exista ya un pago para este pedido.
    const existingPayment = await client.query(
      'SELECT 1 FROM payments WHERE order_id = $1 LIMIT 1', // Consulta SQL: busca un pago previo.
      [order_id] // Pasa el id del pedido como parámetro.
    ); // Cierra la consulta de pago existente.
    // Si hay filas, el pedido ya tiene un pago registrado.
    if (existingPayment.rowCount) {
      await client.query('ROLLBACK'); // Deshace la transacción por pago duplicado.
      transactionOpen = false; // Marca la transacción como cerrada.
      return res.status(409).json({ message: 'El pedido ya tiene un pago registrado' }); // Responde 409.
    } // Cierra la validación de pago duplicado.

    // Verifica que el importe coincida con el total del pedido.
    const amountMatches = await client.query(
      'SELECT total = $2::numeric AS matches FROM orders WHERE id = $1', // Consulta SQL: compara totales.
      [order_id, amount] // Pasa el id del pedido y el importe validado.
    ); // Cierra la consulta de comprobación de importe.
    // Rechaza el pago si los importes no coinciden.
    if (!amountMatches.rows[0]?.matches) {
      await client.query('ROLLBACK'); // Deshace la transacción por importe distinto.
      transactionOpen = false; // Marca la transacción como cerrada.
      return res.status(400).json({ message: 'El importe debe coincidir con el total del pedido' }); // Responde 400.
    } // Cierra la validación de coincidencia de importe.

    // Serie/número de boleta o factura //
    const docSerie = serie || (documento === 'factura' ? 'F001' : 'B001'); // Usa la serie enviada o una por defecto.
    const docNumero = numero || String(Date.now()).slice(-8); // Genera un número a partir del timestamp si falta.

    // Inserta el nuevo registro de pago en la base de datos.
    const { rows: payRows } = await client.query(
      // Consulta SQL: inserta el pago y devuelve el registro; las líneas interiores dan columnas y valores.
      `INSERT INTO payments
        (order_id, metodo, documento, serie, numero, monto, referencia, cliente_nombre, cliente_documento, cajero_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      // Arreglo de valores en el mismo orden que las columnas del insert.
      [
        order_id, // Id del pedido pagado.
        metodo, // Método de pago.
        documento, // Tipo de comprobante.
        docSerie, // Serie del comprobante.
        docNumero, // Número del comprobante.
        amount, // Importe del pago.
        referencia || null, // Referencia o nulo si no se envió.
        cliente_nombre || null, // Nombre del cliente o nulo.
        cliente_documento || null, // Documento del cliente o nulo.
        req.user.id, // Id del cajero autenticado.
      ] // Cierra el arreglo de valores del insert.
    ); // Cierra la consulta de inserción de pago.

    // Pasa el pedido a estado pagado //
    // Actualiza el pedido a pagado y registra quién cobró.
    const { rows: orderRows } = await client.query(
      // Consulta SQL: cambia el estado; las líneas interiores fijan fecha, cajero, condición y retorno.
      `UPDATE orders
       SET estado = 'pagado', paid_at = NOW(), cajero_id = $1, updated_at = NOW()
       WHERE id = $2 AND estado = 'pendiente' RETURNING *`,
      [req.user.id, order_id] // Pasa el id del cajero y del pedido.
    ); // Cierra la actualización del pedido.
    // Verifica que la actualización haya afectado al pedido.
    if (!orderRows[0]) {
      throw new Error('No se pudo confirmar el pedido pendiente'); // Lanza error para revertir la transacción.
    } // Cierra la comprobación de actualización del pedido.

    // Si hay caja abierta, registra el ingreso //
    // Busca la sesión de caja abierta del cajero actual.
    const session = await client.query(
      // Consulta SQL: obtiene la sesión de caja más reciente que siga abierta.
      `SELECT id FROM cash_sessions WHERE cajero_id = $1 AND abierta = TRUE ORDER BY abierta_en DESC LIMIT 1`,
      [req.user.id] // Pasa el id del cajero como parámetro.
    ); // Cierra la consulta de sesión de caja.
    // Solo registra el ingreso si existe una caja abierta.
    if (session.rows[0]) {
      // Inserta el movimiento de ingreso por el pago realizado.
      await client.query(
        // Consulta SQL: registra el ingreso; la línea interior aporta los valores.
        `INSERT INTO cash_movements (session_id, tipo, concepto, monto, payment_id)
         VALUES ($1, 'ingreso', $2, $3, $4)`,
        [session.rows[0].id, `Pago ${order.codigo} (${metodo})`, amount, payRows[0].id] // Pasa sesión, concepto, importe e id de pago.
      ); // Cierra la inserción del movimiento de caja.
      // Suma el importe al total de ingresos de la sesión.
      await client.query(
        // Consulta SQL: incrementa el acumulado de ingresos de la caja.
        `UPDATE cash_sessions SET ingresos = ingresos + $1 WHERE id = $2`,
        [amount, session.rows[0].id] // Pasa el importe y el id de la sesión.
      ); // Cierra la actualización de totales de caja.
    } // Cierra el bloque de registro de ingreso en caja.

    // Crea la notificación de nuevo pedido pagado para cocina.
    await client.query(
      // Consulta SQL: inserta la notificación; la línea interior fija valores y mensaje.
      `INSERT INTO notifications (titulo, mensaje, tipo, rol_destino)
       VALUES ('Nuevo pedido pagado', $1, 'pedido', 'cocina')`,
      [`Pedido ${order.codigo} listo para cocina`] // Pasa el mensaje con el código del pedido.
    ); // Cierra la inserción de la notificación.

    await client.query('COMMIT'); // Confirma la transacción al guardar todo correctamente.
    transactionOpen = false; // Marca la transacción como finalizada.

    const items = await database.query('SELECT * FROM order_items WHERE order_id = $1', [order_id]); // Obtiene los productos del pedido.
    const detail = { ...orderRows[0], items: items.rows, payment: payRows[0] }; // Arma el detalle de la respuesta.

    // Notifica a personal y a cocina en tiempo real //
    emitToStaffFn('payments:created', payRows[0]); // Emite el evento de pago creado al personal.
    emitToStaffFn('orders:updated', detail); // Emite la actualización del pedido al personal.
    emitToRoleFn('cocina', 'orders:kitchen', detail); // Envía el pedido a cocina por su rol.
    // Notifica al cliente solo si existe un código de seguimiento.
    if (detail.tracking_code_hash) {
      // Aísla el envío al cliente para no afectar al pago ya guardado.
      try {
        // Emite el cambio de estado al canal de seguimiento del cliente.
        emitToOrderTrackingFn(detail.tracking_code_hash, 'storefront:order-status', {
          estado: detail.estado, // Estado actual del pedido.
          updated_at: detail.updated_at, // Fecha de última actualización.
        }); // Cierra el objeto enviado y la llamada de emisión.
      // Captura fallos del socket sin invalidar el pago.
      } catch (error) {
        console.error('Pago guardado, pero falló la actualización del cliente:', error); // Loguea el error de notificación.
      } // Cierra el manejo de errores del envío al cliente.
    } // Cierra la comprobación del código de seguimiento.

    res.status(201).json(detail); // Responde 201 con el detalle completo del pago.
  // Captura errores generales y revierte la transacción si hace falta.
  } catch (err) {
    if (client && transactionOpen) await client.query('ROLLBACK'); // Deshace cambios si sigue abierta.
    console.error(err); // Loguea el error para diagnóstico.
    res.status(500).json({ message: 'Error al registrar pago' }); // Responde 500 con mensaje genérico.
  // Libera la conexión siempre, incluso si hubo error.
  } finally {
    if (client) client.release(); // Devuelve el cliente al pool de conexiones.
  } // Cierra el bloque try/catch/finally de la ruta POST.
  }); // Cierra la definición de la ruta POST /.

  return router; // Devuelve el router configurado.
} // Cierra la función createPaymentsRouter.

const router = createPaymentsRouter(); // Crea el router principal con dependencias por defecto.
router.createPaymentsRouter = createPaymentsRouter; // Expone la fábrica para inyectar dependencias.

module.exports = router; // Exporta el router para la aplicación Express.
