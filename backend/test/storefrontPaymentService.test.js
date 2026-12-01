const assert = require('node:assert/strict') // Carga el módulo de aserciones estrictas de Node.
const test = require('node:test') // Carga el corredor de pruebas nativo de Node.
const { StorefrontError, createStorefrontOrders } = require('../src/services/storefrontOrders') // Importa el error personalizado y la fábrica del servicio de pedidos.

// Crea una base de datos simulada con un pedido ya pagado para probar reintentos.
function createPaidOrderDatabase(payment) {
  const calls = [] // Registra todas las sentencias SQL ejecutadas por el servicio.
  // Define el pedido pagado que devolverán las consultas simuladas.
  const order = {
    id: 'order-test', // Identificador interno del pedido.
    codigo: 'W-ABC', // Código público del pedido.
    estado: 'pagado', // Estado actual del pedido.
    total: '12.00', // Total del pedido.
    requested_payment_method: 'yape', // Método de pago solicitado por el cliente.
  } // Cierra el pedido simulado.
  // Define el cliente simulado que responde a las consultas SQL.
  const client = {
    // Simula el método query del cliente de base de datos.
    async query(sql) {
      const statement = sql.trim() // Normaliza la sentencia quitando espacios alrededor.
      calls.push(statement) // Guarda la sentencia recibida para comprobarla después.

      // Responde a las sentencias de control de transacción sin filas.
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) {
        return { rows: [], rowCount: 0 } // Devuelve un resultado vacío para iniciar, confirmar o revertir.
      } // Cierra el manejo de transacciones.
      // Responde a la consulta del pedido por su código de seguimiento.
      if (statement.startsWith('SELECT o.id, o.codigo, o.estado, o.total,')) {
        return { rows: [order], rowCount: 1 } // Devuelve el pedido pagado simulado.
      } // Cierra la consulta del pedido.
      // Responde a la consulta del pago existente asociado al pedido.
      if (statement.startsWith('SELECT * FROM payments WHERE order_id')) {
        return { rows: [payment], rowCount: 1 } // Devuelve el pago recibido como parámetro.
      } // Cierra la consulta del pago existente.
      // Responde a la consulta general de pedidos con seguimiento.
      if (statement.startsWith('SELECT o.id, o.codigo, o.estado, o.tipo,')) {
        return { rows: [{ ...order, table_id: null }], rowCount: 1 } // Devuelve el pedido sin mesa asociada.
      } // Cierra la consulta general de pedidos.
      // Responde a la consulta de productos del pedido.
      if (statement.startsWith('SELECT id, product_id, nombre, cantidad')) {
        return { rows: [], rowCount: 0 } // Devuelve una lista vacía de productos.
      } // Cierra la consulta de productos.
      // Responde a la consulta de datos del cliente del pedido.
      if (statement.startsWith('SELECT nombre, email, telefono, comprobante')) {
        return { rows: [{ nombre: 'Ana', comprobante: 'boleta' }], rowCount: 1 } // Devuelve un cliente mínimo con boleta.
      } // Cierra la consulta del cliente.
      throw new Error(`Unexpected SQL in payment replay test: ${statement}`) // Falla si aparece una sentencia no prevista.
    }, // Cierra la implementación simulada de query.
    release() {}, // Simula liberar la conexión sin hacer nada.
  } // Cierra el objeto cliente simulado.

  // Devuelve el registro de llamadas junto con una base de datos simulada.
  return {
    calls, // Expone las sentencias SQL ejecutadas.
    database: { connect: async () => client }, // Simula connect devolviendo el cliente preparado.
  } // Cierra el objeto devuelto por createPaidOrderDatabase.
} // Cierra la función createPaidOrderDatabase.

// Prueba que un reintento de pago simulado exitoso devuelva el pago ya existente.
test('reintentar un pago simulado exitoso devuelve el pago existente sin insertar otro', async () => {
  // Define el pago ya registrado que debe reutilizarse.
  const payment = {
    id: 'payment-test', // Identificador del pago existente.
    metodo: 'yape', // Método de pago utilizado.
    monto: '12.00', // Monto del pago.
    referencia: 'SIMULADO-ABC123', // Referencia del pago simulado.
    cajero_id: null, // Indica que no fue registrado por un cajero.
  } // Cierra los datos del pago existente.
  const { calls, database } = createPaidOrderDatabase(payment) // Crea la base simulada con ese pago.
  const service = createStorefrontOrders({ database }) // Crea el servicio con la base simulada.

  const result = await service.simulatePayment('a'.repeat(64), 'aprobado') // Ejecuta el pago simulado con resultado aprobado.

  assert.equal(result.resultado, 'aprobado') // Comprueba que el resultado sea aprobado.
  assert.equal(result.replayed, true) // Comprueba que se marque como pago ya procesado.
  assert.equal(result.order.payment.id, payment.id) // Comprueba que se devuelva el identificador del pago existente.
  assert.equal(calls.some((sql) => sql.startsWith('INSERT INTO payments')), false) // Comprueba que no se insertara otro pago.
  assert.equal(calls.includes('COMMIT'), true) // Comprueba que la transacción se confirmara.
}) // Cierra la prueba de reintento de pago simulado.

// Prueba que un pago registrado por Caja no se trate como reintento simulado.
test('no trata un pago registrado por Caja como reintento simulado', async () => {
  const { database } = createPaidOrderDatabase({ // Crea la base simulada con un pago de cajero.
    id: 'cashier-payment', // Identificador del pago registrado por Caja.
    metodo: 'yape', // Método de pago utilizado.
    monto: '12.00', // Monto del pago.
    referencia: 'SIMULADO-FAKE', // Referencia engañosa que simula un pago simulado.
    cajero_id: 'cashier-test', // Identificador del cajero que registró el pago.
  }) // Cierra la creación de la base simulada.
  const service = createStorefrontOrders({ database }) // Crea el servicio con la base simulada.

  // Verifica que simular el pago produzca un error de pedido ya pagado.
  await assert.rejects(
    service.simulatePayment('a'.repeat(64), 'aprobado'), // Intenta simular un pago sobre el pedido ya pagado.
    // Define el validador del error esperado.
    (error) =>
      // Comprueba que el error sea del tipo personalizado del storefront.
      error instanceof StorefrontError &&
      // Comprueba que el error tenga el código HTTP 409.
      error.status === 409 &&
      /ya fue pagado/.test(error.message), // Comprueba que el mensaje indique que ya fue pagado.
  ) // Cierra la comprobación del error rechazado.
}) // Cierra la prueba de pago registrado por Caja.
