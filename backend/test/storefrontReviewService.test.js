const assert = require('node:assert/strict') // Carga el módulo de aserciones estrictas de Node.
const test = require('node:test') // Carga el corredor de pruebas nativo de Node.
// Importa el error personalizado, la fábrica del servicio y el hasheador de tokens.
const {
  StorefrontError, // Error personalizado lanzado por el servicio del storefront.
  createStorefrontOrders, // Fábrica que crea el servicio de pedidos.
  hashOpaqueToken, // Genera el hash del token opaco de seguimiento.
} = require('../src/services/storefrontOrders') // Cierra la importación desde el servicio de pedidos.

// Crea una base de datos simulada para probar el envío de reseñas.
function createReviewDatabase({ estado = 'entregado', existingReview = null } = {}) {
  const calls = [] // Registra las sentencias SQL y sus valores para verificarlas después.
  let review = existingReview // Guarda una reseña previa si la prueba la proporciona.
  // Define el cliente simulado que responde a las consultas SQL.
  const client = {
    // Simula el método query del cliente de base de datos.
    async query(sql, values = []) {
      const statement = sql.trim() // Normaliza la sentencia quitando espacios alrededor.
      calls.push({ statement, values }) // Guarda la sentencia y sus parámetros.

      // Responde a las sentencias de control de transacción sin filas.
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) {
        return { rows: [], rowCount: 0 } // Devuelve un resultado vacío para transacciones.
      } // Cierra el manejo de transacciones.
      // Responde a la consulta que obtiene el estado del pedido y el nombre del cliente.
      if (statement.startsWith('SELECT o.id, o.estado, c.nombre')) {
        // Devuelve el pedido con el estado indicado por la prueba.
        return {
          rows: [{ id: 'order-1', estado, nombre: 'Ana Cliente' }], // Incluye el estado configurable del pedido.
          rowCount: 1, // Indica que se encontró una fila.
        } // Cierra el resultado de la consulta del pedido.
      } // Cierra la consulta del pedido.
      // Responde a la inserción de una reseña.
      if (statement.startsWith('INSERT INTO reviews')) {
        if (review) return { rows: [], rowCount: 0 } // Simula que ya existe una reseña y no inserta otra.
        // Construye la reseña creada a partir de los valores recibidos.
        review = {
          id: 'review-1', // Identificador asignado a la reseña.
          calificacion: values[1], // Calificación tomada del segundo parámetro.
          comentario: values[2], // Comentario tomado del tercer parámetro.
          created_at: '2026-11-29T12:00:00Z', // Fecha fija de creación para la prueba.
        } // Cierra la reseña creada.
        return { rows: [review], rowCount: 1 } // Devuelve la reseña recién creada.
      } // Cierra la inserción de reseñas.
      // Responde a la consulta de la reseña existente.
      if (statement.startsWith('SELECT id, calificacion, comentario, created_at')) {
        return { rows: review ? [review] : [], rowCount: review ? 1 : 0 } // Devuelve la reseña si existe.
      } // Cierra la consulta de reseñas.
      throw new Error(`Unexpected SQL in review test: ${statement}`) // Falla si aparece una sentencia no prevista.
    }, // Cierra la implementación simulada de query.
    release() {}, // Simula liberar la conexión sin hacer nada.
  } // Cierra el objeto cliente simulado.

  // Devuelve el registro de llamadas junto con una base de datos simulada.
  return {
    calls, // Expone las sentencias y valores ejecutados.
    database: { connect: async () => client }, // Simula connect devolviendo el cliente preparado.
  } // Cierra el objeto devuelto por createReviewDatabase.
} // Cierra la función createReviewDatabase.

// Prueba que se guarde una calificación para un pedido entregado usando el token hasheado.
test('guarda una calificación para un pedido entregado con el token hasheado', async () => {
  const { calls, database } = createReviewDatabase() // Crea la base simulada sin reseña previa.
  const service = createStorefrontOrders({ database }) // Crea el servicio con la base simulada.

  // Envía una reseña con espacios que deberán recortarse antes de guardarse.
  const result = await service.submitTrackedReview('a'.repeat(64), {
    calificacion: 5, // Calificación máxima enviada.
    comentario: '  Excelente servicio  ', // Comentario con espacios que se espera recortar.
  }) // Cierra la llamada a submitTrackedReview.

  assert.equal(result.created, true) // Comprueba que la reseña se haya creado.
  assert.equal(result.review.calificacion, 5) // Comprueba que se guardara la calificación enviada.
  assert.equal(result.review.comentario, 'Excelente servicio') // Comprueba que se recortaran los espacios del comentario.
  assert.deepEqual(calls[1].values, [hashOpaqueToken('a'.repeat(64))]) // Comprueba que la consulta use el hash del token.
  assert.equal(calls.some(({ statement }) => statement === 'COMMIT'), true) // Comprueba que se confirmara la transacción.
}) // Cierra la prueba de guardado de reseña.

// Prueba que no se pueda calificar un pedido que todavía no fue entregado.
test('no permite calificar antes de que el pedido sea entregado', async () => {
  const { calls, database } = createReviewDatabase({ estado: 'listo' }) // Crea la base con el pedido en estado listo.
  const service = createStorefrontOrders({ database }) // Crea el servicio con la base simulada.

  // Verifica que enviar la reseña produzca un error de estado inválido.
  await assert.rejects(
    service.submitTrackedReview('a'.repeat(64), { calificacion: 4 }), // Intenta calificar un pedido aún no entregado.
    // Define el validador del error esperado.
    (error) =>
      // Comprueba que el error sea del tipo personalizado del storefront.
      error instanceof StorefrontError &&
      // Comprueba que el error tenga el código HTTP 409.
      error.status === 409 &&
      /después de que sea entregado/.test(error.message), // Comprueba que el mensaje exija la entrega previa.
  ) // Cierra la comprobación del error rechazado.

  // Verifica que no se haya ejecutado ninguna inserción de reseña.
  assert.equal(
    calls.some(({ statement }) => statement.startsWith('INSERT INTO reviews')), // Busca inserciones de reseñas en el registro.
    false, // Exige que no haya ninguna.
  ) // Cierra la comprobación de ausencia de inserción.
  assert.equal(calls.some(({ statement }) => statement === 'ROLLBACK'), true) // Comprueba que se revertiera la transacción.
}) // Cierra la prueba de rechazo por pedido no entregado.

// Prueba que se devuelva la reseña existente en lugar de insertar una segunda.
test('devuelve la calificación existente en lugar de insertar una segunda', async () => {
  // Define la reseña que ya existe en la base simulada.
  const existingReview = {
    id: 'review-existing', // Identificador de la reseña previa.
    calificacion: 3, // Calificación original de la reseña.
    comentario: 'Bien', // Comentario original de la reseña.
    created_at: '2026-11-28T12:00:00Z', // Fecha de creación de la reseña previa.
  } // Cierra los datos de la reseña existente.
  const { calls, database } = createReviewDatabase({ existingReview }) // Crea la base con esa reseña previa.
  const service = createStorefrontOrders({ database }) // Crea el servicio con la base simulada.

  // Intenta enviar una nueva calificación sobre un pedido ya reseñado.
  const result = await service.submitTrackedReview('a'.repeat(64), {
    calificacion: 5, // Nueva calificación que no debe reemplazar a la existente.
  }) // Cierra la llamada a submitTrackedReview.

  assert.equal(result.created, false) // Comprueba que no se haya creado una reseña nueva.
  assert.equal(result.review.id, 'review-existing') // Comprueba que se devuelva la reseña anterior.
  // Verifica que solo se intentara una inserción de reseña.
  assert.equal(
    calls.filter(({ statement }) => statement.startsWith('INSERT INTO reviews')) // Filtra las inserciones de reseñas registradas.
      .length, // Cuenta cuántas inserciones se intentaron.
    1, // Exige que sea exactamente una.
  ) // Cierra la comprobación del número de inserciones.
}) // Cierra la prueba de reseña existente.

// Prueba que las calificaciones fuera de rango se rechacen sin consultar la base de datos.
test('rechaza calificaciones fuera del rango sin consultar la base de datos', async () => {
  let connected = false // Marca si el servicio intentó abrir una conexión.
  // Crea el servicio con una base que falla si se intenta conectar.
  const service = createStorefrontOrders({
    // Inicia la configuración de la base simulada.
    database: {
      // Simula connect y registra el intento de conexión.
      connect: async () => {
        connected = true // Marca que se intentó conectar.
        throw new Error('No debe conectarse') // Falla porque la validación debió ocurrir antes.
      }, // Cierra la implementación de connect.
    }, // Cierra la configuración de la base.
  }) // Cierra la creación del servicio.

  // Verifica que una calificación de 6 produzca un error de validación.
  await assert.rejects(
    service.submitTrackedReview('a'.repeat(64), { calificacion: 6 }), // Envía una calificación fuera del rango permitido.
    // Define el validador del error esperado.
    (error) =>
      // Comprueba que el error sea del tipo personalizado del storefront.
      error instanceof StorefrontError &&
      // Comprueba que el error tenga el código HTTP 400.
      error.status === 400 &&
      /1 a 5 estrellas/.test(error.message), // Comprueba que el mensaje indique el rango permitido.
  ) // Cierra la comprobación del error rechazado.
  assert.equal(connected, false) // Comprueba que nunca se intentara conectar a la base.
}) // Cierra la prueba de rechazo por rango inválido.

// Prueba que la consulta de seguimiento incluya la reseña guardada.
test('incluye la calificación guardada en la consulta de seguimiento', async () => {
  // Define la reseña esperada en la respuesta de seguimiento.
  const review = {
    id: 'review-1', // Identificador de la reseña.
    calificacion: 5, // Calificación de la reseña.
    comentario: 'Excelente', // Comentario de la reseña.
    created_at: '2026-11-29T12:00:00Z', // Fecha de creación de la reseña.
  } // Cierra los datos de la reseña.
  const calls = [] // Registra las consultas SQL y sus parámetros.
  // Define una base simulada que responde a la consulta de seguimiento.
  const database = {
    // Simula el método query del cliente de base de datos.
    async query(sql, values) {
      calls.push({ sql, values }) // Guarda la consulta y sus parámetros.
      // Responde a la consulta que trae el pedido junto con su reseña.
      if (sql.includes('LEFT JOIN reviews r')) {
        // Devuelve un pedido entregado con la reseña incluida.
        return {
          rows: [{ codigo: 'W-ABC', estado: 'entregado', review }], // Incluye la reseña en la fila del pedido.
          rowCount: 1, // Indica que se encontró una fila.
        } // Cierra el resultado de la consulta de seguimiento.
      } // Cierra la consulta con reseña.
      if (sql.includes('FROM order_items')) return { rows: [], rowCount: 0 } // Devuelve una lista vacía de productos.
      throw new Error(`Unexpected SQL in tracked review test: ${sql}`) // Falla si aparece una consulta no prevista.
    }, // Cierra la implementación simulada de query.
  } // Cierra el objeto de base simulada.
  const service = createStorefrontOrders({ database }) // Crea el servicio con la base simulada.

  const order = await service.findTrackedOrder('a'.repeat(64)) // Busca el pedido usando el token de seguimiento.

  assert.equal(order.review.id, 'review-1') // Comprueba que se incluya el identificador de la reseña.
  assert.equal(order.review.calificacion, 5) // Comprueba que se incluya la calificación guardada.
  assert.deepEqual(calls[0].values, [hashOpaqueToken('a'.repeat(64))]) // Comprueba que la consulta usara el hash del token.
}) // Cierra la prueba de seguimiento con reseña.
