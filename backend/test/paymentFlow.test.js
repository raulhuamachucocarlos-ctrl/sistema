// Importa aserciones estrictas de Node para validar los resultados del test.
const assert = require('node:assert/strict')
// Importa el servidor HTTP nativo para levantar la aplicación de prueba.
const http = require('node:http')
// Importa Express para construir la aplicación de prueba.
const express = require('express')
// Importa jsonwebtoken para generar tokens de autenticación falsos.
const jwt = require('jsonwebtoken')
// Importa el runner de pruebas nativo de Node.
const test = require('node:test')
// Importa el router de pedidos bajo prueba.
const ordersRouter = require('../src/routes/orders')
// Importa el router de pagos bajo prueba.
const paymentsRouter = require('../src/routes/payments')

// Define la clave secreta usada para firmar los tokens de prueba.
const JWT_SECRET = 'payment-flow-test-secret'
// Define el identificador del cajero que realiza los pagos simulados.
const CAJERO_ID = 'a8f3f145-6e86-4f85-9485-208cf0cecc36'
// Define el identificador del pedido fijo usado en todas las pruebas.
const ORDER_ID = '07bd61ab-ff6a-4a2d-a9a2-16f3c68084b4'

// Convierte un importe decimal en centavos enteros para comparar montos.
function cents(value) {
  // Separa la parte entera de la decimal del valor recibido.
  const [whole, fraction = ''] = String(value).split('.')
  // Escala la parte entera y rellena la decimal hasta dos cifras.
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
} // Cierra la función cents.

// Define una base de datos en memoria que simula las consultas reales.
class MemoryDatabase {
  // Inicializa el pedido, los pagos, los artículos y el control de bloqueo.
  constructor() {
    // Prepara el pedido inicial en estado pendiente.
    this.order = {
      id: ORDER_ID, // Asigna el identificador fijo del pedido.
      codigo: 'W-TEST', // Asigna un código de prueba legible.
      estado: 'pendiente', // Marca el pedido como pendiente de pago.
      total: '12.00', // Define el total que debe coincidir con el pago.
      table_id: null, // Indica que el pedido no tiene mesa asignada.
      tracking_code_hash: 'b'.repeat(64), // Genera un hash falso de 64 caracteres.
    } // Cierra el objeto del pedido simulado.
    this.payments = [] // Inicializa la lista de pagos registrados.
    // Prepara la lista de artículos del pedido.
    this.items = [
      // Define el único artículo de prueba del pedido.
      {
        id: 'item-1', // Identifica el artículo simulado.
        order_id: ORDER_ID, // Vincula el artículo con el pedido de prueba.
        nombre: 'Plato de prueba', // Nombre del producto consumido.
        cantidad: 1, // Cantidad comprada del producto.
        precio_unitario: '12.00', // Precio unitario decimal del producto.
        subtotal: '12.00', // Subtotal decimal del artículo.
      }, // Cierra el objeto del artículo.
    ] // Cierra la lista de artículos.
    this.locked = false // Indica que inicialmente no hay bloqueo activo.
    this.waiters = [] // Guarda las promesas en espera del bloqueo.
    this.lastKitchenQuery = '' // Registra la última consulta ejecutada por cocina.
  } // Cierra el constructor.

  // Adquiere un bloqueo exclusivo simulado sobre el pedido.
  async acquireOrderLock() {
    // Comprueba si el bloqueo está libre.
    if (!this.locked) {
      this.locked = true // Marca el bloqueo como ocupado.
      return // Termina porque ya se obtuvo el bloqueo.
    } // Cierra la rama de bloqueo libre.
    await new Promise((resolve) => this.waiters.push(resolve)) // Encola la espera hasta que se libere el bloqueo.
  } // Cierra acquireOrderLock.

  // Libera el bloqueo despertando al siguiente esperador o marcándolo libre.
  releaseOrderLock() {
    const next = this.waiters.shift() // Toma al primer esperador de la cola.
    if (next) next() // Despierta al esperador si existe.
    else this.locked = false // Si no hay esperadores, deja el bloqueo libre.
  } // Cierra releaseOrderLock.

  // Simula las consultas de lectura que no forman parte de una transacción.
  async query(sql, values = []) {
    const statement = sql.replace(/\s+/g, ' ').trim() // Normaliza espacios para comparar la consulta.
    // Detecta la consulta de artículos del pedido.
    if (statement.startsWith('SELECT * FROM order_items')) {
      return { rows: this.items, rowCount: this.items.length } // Devuelve todos los artículos simulados.
    } // Cierra la rama de artículos.
    // Detecta la consulta principal de pedidos para cocina.
    if (statement.startsWith('SELECT o.*, t.numero AS mesa_numero, m.nombre AS mozo_nombre')) {
      this.lastKitchenQuery = statement // Guarda la consulta para verificarla después.
      // Calcula si el pedido es elegible para aparecer en cocina.
      const eligible =
        // Exige que el pedido esté pagado o ya en cocina.
        this.order.estado === 'pagado' || this.order.estado === 'en_cocina'
      const paid = this.payments.some((payment) => payment.order_id === this.order.id) // Comprueba que exista pago del pedido.
      const rows = eligible && paid ? [{ ...this.order, items: undefined }] : [] // Devuelve el pedido solo si es elegible y pagado.
      return { rows, rowCount: rows.length } // Devuelve las filas y su cantidad.
    } // Cierra la rama de consulta de cocina.
    // Detecta la verificación EXISTS usada por el filtro de cocina.
    if (statement.startsWith('SELECT 1 FROM orders o')) {
      // Determina si la comprobación EXISTS debe dar verdadero.
      const eligible =
        // Exige que el identificador coincida con el pedido simulado.
        values[0] === this.order.id &&
        // Exige que el estado sea pagado o en cocina.
        ['pagado', 'en_cocina'].includes(this.order.estado) &&
        this.payments.some((payment) => payment.order_id === this.order.id) // Exige que exista un pago registrado.
      return { rows: eligible ? [{ '?column?': 1 }] : [], rowCount: eligible ? 1 : 0 } // Devuelve una fila cuando es elegible.
    } // Cierra la rama EXISTS.
    // Detecta la lectura simple de un pedido.
    if (statement.startsWith('SELECT o.*')) {
      const rows = values[0] === this.order.id ? [{ ...this.order }] : [] // Devuelve el pedido solo si el id coincide.
      return { rows, rowCount: rows.length } // Devuelve las filas y su cantidad.
    } // Cierra la rama de lectura simple.
    throw new Error(`Consulta no simulada: ${statement}`) // Falla si aparece una consulta no prevista.
  } // Cierra query.

  // Simula la obtención de un cliente con transacciones y bloqueo.
  async connect() {
    const database = this // Conserva la referencia a la base de datos simulada.
    let order // Guarda la copia del pedido dentro de la transacción.
    let stagedPayment // Guarda el pago pendiente de confirmar.
    let ownsLock = false // Indica si esta conexión posee el bloqueo.
    let transactionOpen = false // Indica si hay una transacción abierta.

    // Devuelve un cliente con métodos query y release.
    return {
      // Ejecuta consultas dentro de la transacción simulada.
      async query(sql, values = []) {
        const statement = sql.replace(/\s+/g, ' ').trim() // Normaliza la consulta recibida.
        // Detecta el inicio de transacción.
        if (statement === 'BEGIN') {
          transactionOpen = true // Marca la transacción como abierta.
          return { rows: [], rowCount: 0 } // Confirma el inicio sin devolver filas.
        } // Cierra la rama BEGIN.
        // Detecta la confirmación de la transacción.
        if (statement === 'COMMIT') {
          if (stagedPayment) database.payments.push(stagedPayment) // Registra el pago preparado al confirmar.
          if (order) database.order = order // Aplica el estado final del pedido.
          transactionOpen = false // Cierra la transacción.
          // Libera el bloqueo si esta conexión lo tenía.
          if (ownsLock) {
            ownsLock = false // Marca que ya no se posee el bloqueo.
            database.releaseOrderLock() // Libera el bloqueo de la base simulada.
          } // Cierra la liberación del bloqueo en COMMIT.
          return { rows: [], rowCount: 0 } // Confirma el COMMIT sin devolver filas.
        } // Cierra la rama COMMIT.
        // Detecta el descarte de la transacción.
        if (statement === 'ROLLBACK') {
          transactionOpen = false // Cierra la transacción sin aplicar cambios.
          stagedPayment = null // Descarta el pago preparado.
          // Libera el bloqueo si esta conexión lo tenía.
          if (ownsLock) {
            ownsLock = false // Marca que ya no se posee el bloqueo.
            database.releaseOrderLock() // Libera el bloqueo de la base simulada.
          } // Cierra la liberación del bloqueo en ROLLBACK.
          return { rows: [], rowCount: 0 } // Confirma el ROLLBACK sin devolver filas.
        } // Cierra la rama ROLLBACK.
        // Detecta el bloqueo del pedido con SELECT FOR UPDATE.
        if (statement === 'SELECT * FROM orders WHERE id = $1 FOR UPDATE') {
          await database.acquireOrderLock() // Espera a obtener el bloqueo del pedido.
          ownsLock = true // Registra que esta conexión posee el bloqueo.
          order = values[0] === database.order.id ? { ...database.order } : null // Copia el pedido si el id coincide.
          return { rows: order ? [order] : [], rowCount: order ? 1 : 0 } // Devuelve el pedido bloqueado.
        } // Cierra la rama FOR UPDATE.
        // Detecta la comprobación de pago existente para el pedido.
        if (statement === 'SELECT 1 FROM payments WHERE order_id = $1 LIMIT 1') {
          const exists = database.payments.some((payment) => payment.order_id === values[0]) // Indica si ya hay pago del pedido.
          return { rows: exists ? [{ '?column?': 1 }] : [], rowCount: exists ? 1 : 0 } // Devuelve una fila si el pago existe.
        } // Cierra la rama de pago existente.
        // Detecta la comparación del total enviado con el total del pedido.
        if (statement === 'SELECT total = $2::numeric AS matches FROM orders WHERE id = $1') {
          // Devuelve el resultado de la comparación de importes.
          return {
            rows: [{ matches: Boolean(order && cents(order.total) === cents(values[1])) }], // Compara ambos importes en centavos.
            rowCount: 1, // Indica que siempre hay una fila de resultado.
          } // Cierra el objeto devuelto por la comparación de total.
        } // Cierra la rama de comparación de total.
        // Detecta la inserción del pago dentro de la transacción.
        if (statement.startsWith('INSERT INTO payments')) {
          // Prepara el pago que se registrará al hacer COMMIT.
          stagedPayment = {
            id: 'payment-1', // Asigna un identificador fijo al pago.
            order_id: values[0], // Guarda el pedido al que pertenece el pago.
            metodo: values[1], // Guarda el método de pago enviado.
            documento: values[2], // Guarda el tipo de documento enviado.
            monto: values[5], // Guarda el monto del pago.
            cajero_id: values[9], // Guarda el cajero que registra el pago.
          } // Cierra el objeto del pago preparado.
          return { rows: [stagedPayment], rowCount: 1 } // Devuelve el pago preparado como fila.
        } // Cierra la rama INSERT INTO payments.
        // Detecta el paso del pedido a estado pagado.
        if (statement.startsWith("UPDATE orders SET estado = 'pagado'")) {
          if (!order || order.estado !== 'pendiente') return { rows: [], rowCount: 0 } // Rechaza el cambio si no hay pedido pendiente.
          order = { ...order, estado: 'pagado', cajero_id: values[0] } // Marca el pedido pagado y asigna el cajero.
          return { rows: [order], rowCount: 1 } // Devuelve el pedido actualizado.
        } // Cierra la rama de paso a pagado.
        // Detecta la búsqueda de sesión de caja abierta.
        if (statement === 'SELECT id FROM cash_sessions WHERE cajero_id = $1 AND abierta = TRUE ORDER BY abierta_en DESC LIMIT 1') {
          return { rows: [], rowCount: 0 } // Simula que no hay sesión de caja abierta.
        } // Cierra la rama de sesión de caja.
        // Detecta la inserción de notificaciones.
        if (statement.startsWith('INSERT INTO notifications')) {
          return { rows: [], rowCount: 1 } // Simula una notificación insertada sin filas.
        } // Cierra la rama de notificaciones.
        // Detecta la comprobación EXISTS de pagos confirmados.
        if (statement.startsWith('SELECT EXISTS (SELECT 1 FROM payments')) {
          // Calcula si el pedido ya tiene un pago confirmado.
          const confirmed = database.payments.some(
            (payment) => payment.order_id === values[0], // Compara el pago con el pedido solicitado.
          ) // Cierra la llamada a some.
          return { rows: [{ confirmed }], rowCount: 1 } // Devuelve el resultado de EXISTS.
        } // Cierra la rama EXISTS de pagos.
        // Detecta el cambio genérico de estado del pedido.
        if (statement.startsWith('UPDATE orders SET estado = $1')) {
          if (!order) return { rows: [], rowCount: 0 } // Rechaza el cambio si no hay pedido en la transacción.
          order = { ...order, estado: values[0] } // Aplica el nuevo estado recibido.
          return { rows: [order], rowCount: 1 } // Devuelve el pedido actualizado.
        } // Cierra la rama de cambio de estado.
        throw new Error(`Consulta transaccional no simulada: ${statement}`) // Falla si aparece una consulta no prevista.
      }, // Cierra el método query del cliente simulado.
      // Devuelve la conexión al liberar recursos.
      release() {
        // Libera el bloqueo si la transacción quedó abierta.
        if (transactionOpen && ownsLock) {
          ownsLock = false // Marca que ya no se posee el bloqueo.
          database.releaseOrderLock() // Libera el bloqueo de la base simulada.
        } // Cierra la liberación al hacer release.
      }, // Cierra el método release del cliente simulado.
    } // Cierra el objeto del cliente devuelto por connect.
  } // Cierra connect.
} // Cierra la clase MemoryDatabase.

// Levanta un servidor Express de prueba con los routers y la base simulada.
async function createTestServer(t, database) {
  process.env.JWT_SECRET = JWT_SECRET // Configura la clave secreta para la autenticación.
  const emissions = [] // Recoge todos los eventos emitidos por los routers.
  const app = express() // Crea la aplicación Express.
  app.use(express.json()) // Habilita el parseo de cuerpos JSON.
  // Registra el router de pagos bajo la ruta indicada.
  app.use(
    '/api/payments', // Prefijo de las rutas de pagos.
    // Crea el router de pagos con la base y capturadores de eventos.
    paymentsRouter.createPaymentsRouter({
      database, // Inyecta la base de datos simulada.
      emitToStaffFn: (...args) => emissions.push(['staff', ...args]), // Captura emisiones al personal.
      emitToRoleFn: (...args) => emissions.push(['role', ...args]), // Captura emisiones por rol.
      emitToOrderTrackingFn: (...args) => emissions.push(['tracking', ...args]), // Captura emisiones de seguimiento.
    }), // Cierra la configuración del router de pagos.
  ) // Cierra el registro del router de pagos.
  // Registra el router de pedidos bajo la ruta indicada.
  app.use(
    '/api/orders', // Prefijo de las rutas de pedidos.
    // Crea el router de pedidos con la base y capturadores de eventos.
    ordersRouter.createOrdersRouter({
      database, // Inyecta la base de datos simulada.
      emitToStaffFn: (...args) => emissions.push(['staff', ...args]), // Captura emisiones al personal.
      emitToStaffExceptRoleFn: (...args) => emissions.push(['staff-except', ...args]), // Captura emisiones excluyendo un rol.
      emitToRoleFn: (...args) => emissions.push(['role', ...args]), // Captura emisiones por rol.
      emitToOrderTrackingFn: (...args) => emissions.push(['tracking', ...args]), // Captura emisiones de seguimiento.
    }), // Cierra la configuración del router de pedidos.
  ) // Cierra el registro del router de pedidos.

  const server = http.createServer(app) // Crea el servidor HTTP sobre la aplicación.
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)) // Escucha en un puerto aleatorio local.
  // Registra el cierre del servidor al terminar la prueba.
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve())) // Cierra el servidor propagando errores.
  })) // Cierra el registro de limpieza del servidor.

  // Genera cabeceras de autenticación para el rol indicado.
  function headers(role) {
    const token = jwt.sign({ id: CAJERO_ID, rol: role }, JWT_SECRET) // Firma un token con el rol solicitado.
    return { Authorization: `Bearer ${token}` } // Devuelve la cabecera Bearer del token.
  } // Cierra la función headers.

  // Devuelve la URL base, los eventos y la función de cabeceras.
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api`, // Construye la URL con el puerto asignado.
    emissions, // Expone los eventos capturados.
    headers, // Expone la función para generar cabeceras.
  } // Cierra el objeto devuelto por createTestServer.
} // Cierra createTestServer.

// Construye el cuerpo JSON de una solicitud de pago.
function paymentBody(monto = '12.00') {
  // Devuelve los datos del pago de prueba.
  return {
    order_id: ORDER_ID, // Identifica el pedido a pagar.
    metodo: 'yape', // Define el método de pago simulado.
    documento: 'boleta', // Define el documento solicitado.
    monto, // Incluye el monto recibido por parámetro.
  } // Cierra el cuerpo del pago.
} // Cierra paymentBody.

// Comprueba que un importe incorrecto no registra pago ni cambia el pedido.
test('rechaza un importe distinto al total sin registrar pago', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada para esta prueba.
  const { baseUrl, headers, emissions } = await createTestServer(t, database) // Levanta el servidor y obtiene sus utilidades.
  // Envía un pago con un centavo de diferencia respecto al total.
  const response = await fetch(`${baseUrl}/payments`, {
    method: 'POST', // Usa el método POST para crear el pago.
    headers: { ...headers('cajero'), 'Content-Type': 'application/json' }, // Autentica como cajero y declara JSON.
    body: JSON.stringify(paymentBody('12.01')), // Serializa el pago con el monto incorrecto.
  }) // Cierra la solicitud de pago rechazado.

  assert.equal(response.status, 400) // Verifica que la respuesta sea de error.
  assert.equal(database.order.estado, 'pendiente') // Verifica que el pedido siga pendiente.
  assert.equal(database.payments.length, 0) // Verifica que no se haya registrado ningún pago.
  assert.equal(emissions.length, 0) // Verifica que no se haya emitido ningún evento.
}) // Cierra la prueba de importe incorrecto.

// Comprueba que dos pagos simultáneos se serializan y solo notifican una vez a cocina.
test('serializa confirmaciones simultáneas y emite Cocina una sola vez', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada para esta prueba.
  const { baseUrl, headers, emissions } = await createTestServer(t, database) // Levanta el servidor y obtiene sus utilidades.
  // Define una función que envía un pago correcto.
  const sendPayment = () =>
    // Envía la solicitud de pago a la API.
    fetch(`${baseUrl}/payments`, {
      method: 'POST', // Usa el método POST para crear el pago.
      headers: { ...headers('cajero'), 'Content-Type': 'application/json' }, // Autentica como cajero y declara JSON.
      body: JSON.stringify(paymentBody()), // Serializa el pago con el monto correcto.
    }) // Cierra la solicitud de pago.

  const responses = await Promise.all([sendPayment(), sendPayment()]) // Lanza ambos pagos al mismo tiempo.
  // Verifica que una respuesta sea 201 y la otra 400.
  assert.deepEqual(
    responses.map((response) => response.status).sort(), // Ordena los códigos de estado obtenidos.
    [201, 400], // Espera un pago creado y uno rechazado.
  ) // Cierra la comparación de estados.
  assert.equal(database.order.estado, 'pagado') // Verifica que el pedido quedó pagado.
  assert.equal(database.payments.length, 1) // Verifica que solo se registró un pago.
  // Verifica que el evento de cocina se emitió una sola vez.
  assert.equal(
    emissions.filter((emission) => emission.includes('orders:kitchen')).length, // Cuenta las emisiones de cocina.
    1, // Espera exactamente una emisión.
  ) // Cierra la comprobación del evento de cocina.
  // Verifica que se emitió el cambio de estado pagado al seguimiento.
  assert.equal(
    // Busca emisiones de seguimiento.
    emissions.some(
      // Examina cada emisión capturada.
      (emission) =>
        // Exige que sea una emisión de seguimiento.
        emission[0] === 'tracking' &&
        // Exige que el evento sea de cambio de estado de la tienda.
        emission[2] === 'storefront:order-status' &&
        emission[3].estado === 'pagado', // Exige que el estado enviado sea pagado.
    ), // Cierra la búsqueda de la emisión de seguimiento.
    true, // Espera que la emisión exista.
  ) // Cierra la comprobación de la emisión de pago.

  // Solicita a cocina los pedidos pagados o en cocina.
  const kitchenResponse = await fetch(
    `${baseUrl}/orders?estados=pagado,en_cocina`, // Filtra por estados visibles para cocina.
    { headers: headers('cocina') }, // Autentica la solicitud como cocina.
  ) // Cierra la solicitud de listado de cocina.
  const kitchenOrders = await kitchenResponse.json() // Convierte la respuesta a JSON.
  assert.equal(kitchenOrders.length, 1) // Verifica que aparezca un solo pedido.
  assert.equal(kitchenOrders[0].estado, 'pagado') // Verifica que el pedido aparezca como pagado.
}) // Cierra la prueba de pagos simultáneos.

// Comprueba que PATCH rechaza saltos, retrocesos y cancelaciones sin permiso.
test('PATCH rechaza saltos, retrocesos y cancelaciones sin permiso', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada para esta prueba.
  const { baseUrl, headers } = await createTestServer(t, database) // Levanta el servidor y obtiene sus utilidades.

  // Intenta marcar el pedido como pagado sin registrar un pago.
  const markPaid = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('admin'), 'Content-Type': 'application/json' }, // Autentica como administrador y declara JSON.
    body: JSON.stringify({ estado: 'pagado' }), // Envía el estado pagado sin pago previo.
  }) // Cierra la solicitud de marcar pagado.
  assert.equal(markPaid.status, 400) // Verifica que el salto a pagado sea rechazado.

  // Intenta iniciar cocina desde el estado pendiente.
  const startCooking = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('cocina'), 'Content-Type': 'application/json' }, // Autentica como cocina y declara JSON.
    body: JSON.stringify({ estado: 'en_cocina' }), // Envía el estado en_cocina.
  }) // Cierra la solicitud de inicio de cocina.
  assert.equal(startCooking.status, 409) // Verifica que el salto de estado sea un conflicto.

  // Repite el intento de iniciar cocina con rol de administrador.
  const adminStartCooking = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('admin'), 'Content-Type': 'application/json' }, // Autentica como administrador y declara JSON.
    body: JSON.stringify({ estado: 'en_cocina' }), // Envía el estado en_cocina.
  }) // Cierra la solicitud administrativa de cocina.
  assert.equal(adminStartCooking.status, 409) // Verifica que tampoco se permita el salto.

  // Intenta marcar listo desde el estado pendiente.
  const pendingReady = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('cocina'), 'Content-Type': 'application/json' }, // Autentica como cocina y declara JSON.
    body: JSON.stringify({ estado: 'listo' }), // Envía el estado listo.
  }) // Cierra la solicitud de pasar a listo.
  assert.equal(pendingReady.status, 409) // Verifica que el salto sea rechazado.

  // Intenta marcar entregado desde el estado pendiente.
  const pendingDelivered = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('mozo'), 'Content-Type': 'application/json' }, // Autentica como mozo y declara JSON.
    body: JSON.stringify({ estado: 'entregado' }), // Envía el estado entregado.
  }) // Cierra la solicitud de entrega anticipada.
  assert.equal(pendingDelivered.status, 409) // Verifica que la entrega anticipada sea rechazada.

  // Intenta cancelar el pedido con el rol de mozo.
  const mozoCancel = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('mozo'), 'Content-Type': 'application/json' }, // Autentica como mozo y declara JSON.
    body: JSON.stringify({ estado: 'cancelado' }), // Envía el estado cancelado.
  }) // Cierra la solicitud de cancelación del mozo.
  assert.equal(mozoCancel.status, 403) // Verifica que el mozo no tenga permiso para cancelar.

  // Solicita a cocina los pedidos pagados o en cocina.
  const kitchenList = await fetch(`${baseUrl}/orders?estados=pagado,en_cocina`, {
    headers: headers('cocina'), // Autentica la solicitud como cocina.
  }) // Cierra la solicitud de listado de cocina.
  assert.deepEqual(await kitchenList.json(), []) // Verifica que cocina no vea el pedido sin pagar.
  assert.match(database.lastKitchenQuery, /EXISTS \(SELECT 1 FROM payments/) // Verifica que la consulta use EXISTS de pagos.

  // Solicita el detalle del pedido con rol de cocina.
  const kitchenDetail = await fetch(`${baseUrl}/orders/${ORDER_ID}`, {
    headers: headers('cocina'), // Autentica la solicitud como cocina.
  }) // Cierra la solicitud de detalle de cocina.
  assert.equal(kitchenDetail.status, 404) // Verifica que cocina no pueda ver el pedido impago.

  // Cancela el pedido con el rol de cajero, que sí tiene permiso.
  const cancel = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('cajero'), 'Content-Type': 'application/json' }, // Autentica como cajero y declara JSON.
    body: JSON.stringify({ estado: 'cancelado' }), // Envía el estado cancelado.
  }) // Cierra la solicitud de cancelación válida.
  assert.equal(cancel.status, 200) // Verifica que la cancelación sea aceptada.
  assert.equal(database.order.estado, 'cancelado') // Verifica que el pedido quede cancelado.

  // Intenta cambiar un pedido cancelado a entregado.
  const terminalChange = await fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
    method: 'PATCH', // Usa PATCH para cambiar el estado.
    headers: { ...headers('admin'), 'Content-Type': 'application/json' }, // Autentica como administrador y declara JSON.
    body: JSON.stringify({ estado: 'entregado' }), // Envía el estado entregado.
  }) // Cierra la solicitud de cambio desde estado terminal.
  assert.equal(terminalChange.status, 409) // Verifica que el estado terminal no se pueda cambiar.
  assert.equal(database.order.estado, 'cancelado') // Verifica que el pedido siga cancelado.
  assert.equal(database.payments.length, 0) // Verifica que nunca se registró un pago.
}) // Cierra la prueba de transiciones inválidas.

// Comprueba que solo se permite el flujo completo pago, cocina y entrega.
test('permite solo el flujo completo de pago, cocina y entrega', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada para esta prueba.
  const { baseUrl, headers, emissions } = await createTestServer(t, database) // Levanta el servidor y obtiene sus utilidades.
  // Registra el pago correcto del pedido.
  const payment = await fetch(`${baseUrl}/payments`, {
    method: 'POST', // Usa POST para crear el pago.
    headers: { ...headers('cajero'), 'Content-Type': 'application/json' }, // Autentica como cajero y declara JSON.
    body: JSON.stringify(paymentBody()), // Serializa el pago con el monto correcto.
  }) // Cierra la solicitud de pago.
  assert.equal(payment.status, 201) // Verifica que el pago se haya creado.
  assert.equal(database.order.estado, 'pagado') // Verifica que el pedido quedó pagado.
  assert.equal(database.payments.length, 1) // Verifica que se registró un pago.

  // Define una función para avanzar el estado con un rol concreto.
  const advance = async (role, estado) =>
    // Envía la solicitud de cambio de estado.
    fetch(`${baseUrl}/orders/${ORDER_ID}/estado`, {
      method: 'PATCH', // Usa PATCH para cambiar el estado.
      headers: { ...headers(role), 'Content-Type': 'application/json' }, // Autentica con el rol indicado y declara JSON.
      body: JSON.stringify({ estado }), // Serializa el nuevo estado solicitado.
    }) // Cierra la solicitud de avance de estado.

  // Intenta retroceder desde pagado a pendiente.
  const paidToPending = await advance('admin', 'pendiente')
  assert.equal(paidToPending.status, 400) // Verifica que el retroceso sea rechazado.
  assert.equal(database.order.estado, 'pagado') // Verifica que el pedido siga pagado.

  // Pasa el pedido de pagado a en cocina.
  const cooking = await advance('cocina', 'en_cocina')
  assert.equal(cooking.status, 200) // Verifica que el avance sea aceptado.
  assert.equal(database.order.estado, 'en_cocina') // Verifica que el pedido esté en cocina.
  // Verifica que se emitió el cambio de estado en cocina al seguimiento.
  assert.equal(
    // Busca emisiones de seguimiento.
    emissions.some(
      // Examina cada emisión capturada.
      (emission) =>
        // Exige que sea una emisión de seguimiento.
        emission[0] === 'tracking' &&
        // Exige que el evento sea de cambio de estado de la tienda.
        emission[2] === 'storefront:order-status' &&
        emission[3].estado === 'en_cocina', // Exige que el estado enviado sea en_cocina.
    ), // Cierra la búsqueda de la emisión de seguimiento.
    true, // Espera que la emisión exista.
  ) // Cierra la comprobación de la emisión de cocina.

  // Intenta retroceder desde en cocina a pendiente.
  const cookingToPending = await advance('admin', 'pendiente')
  assert.equal(cookingToPending.status, 400) // Verifica que el retroceso sea rechazado.
  assert.equal(database.order.estado, 'en_cocina') // Verifica que el pedido siga en cocina.

  // Pasa el pedido de en cocina a listo.
  const ready = await advance('cocina', 'listo')
  assert.equal(ready.status, 200) // Verifica que el avance sea aceptado.
  assert.equal(database.order.estado, 'listo') // Verifica que el pedido esté listo.

  // Intenta retroceder desde listo a pendiente.
  const readyToPending = await advance('admin', 'pendiente')
  assert.equal(readyToPending.status, 400) // Verifica que el retroceso sea rechazado.
  assert.equal(database.order.estado, 'listo') // Verifica que el pedido siga listo.

  // Entrega el pedido con el rol de mozo.
  const delivered = await advance('mozo', 'entregado')
  assert.equal(delivered.status, 200) // Verifica que la entrega sea aceptada.
  assert.equal(database.order.estado, 'entregado') // Verifica que el pedido esté entregado.

  // Intenta retroceder desde entregado a pendiente.
  const deliveredToPending = await advance('admin', 'pendiente')
  assert.equal(deliveredToPending.status, 400) // Verifica que el retroceso sea rechazado.
  assert.equal(database.order.estado, 'entregado') // Verifica que el pedido siga entregado.

  // Intenta cancelar un pedido ya entregado.
  const terminalChange = await advance('admin', 'cancelado')
  assert.equal(terminalChange.status, 409) // Verifica que el estado terminal no se pueda cambiar.
  assert.equal(database.order.estado, 'entregado') // Verifica que el pedido siga entregado.
  assert.equal(database.payments.length, 1) // Verifica que el pago único permanezca registrado.
}) // Cierra la prueba del flujo completo permitido.
