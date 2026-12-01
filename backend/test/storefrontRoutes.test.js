const assert = require('node:assert/strict') // Carga el módulo de aserciones estrictas de Node.
const http = require('node:http') // Carga el módulo HTTP para levantar un servidor de prueba.
const express = require('express') // Carga Express para montar el router del storefront.
const test = require('node:test') // Carga el corredor de pruebas nativo de Node.
const storefrontRouter = require('../src/routes/storefront') // Carga el router de rutas públicas del storefront.

// Prueba las rutas públicas, el filtrado de datos privados y el paso de la clave idempotente.
test('expone rutas públicas acotadas y pasa la clave idempotente al servicio', async (t) => {
  const calls = [] // Registra las claves de idempotencia recibidas por createOrder.
  const emissions = [] // Registra los eventos emitidos por el router.
  // Define un servicio simulado con respuestas para todas las rutas probadas.
  const service = {
    loadProducts: async () => ({ products: [{ id: 'product-1' }], categories: [] }), // Devuelve un producto y ninguna categoría.
    resolveTable: async (token) => ({ numero: 7, zona: 'Salón', token }), // Resuelve una mesa a partir del token recibido.
    // Simula la creación de pedidos guardando la clave idempotente recibida.
    createOrder: async (_body, key) => {
      calls.push(key) // Guarda la clave de idempotencia para verificarla después.
      // Devuelve el resultado de la creación del pedido.
      return {
        created: calls.length === 1, // Marca como creado solo la primera llamada.
        trackingCode: 'a'.repeat(64), // Código de seguimiento simulado.
        // Inicia los datos públicos del pedido creado.
        order: {
          codigo: 'W-ABC', // Código visible del pedido.
          estado: 'pendiente', // Estado inicial del pedido.
          total: '12.00', // Total del pedido.
          created_at: '2026-11-26T12:00:00Z', // Fecha de creación del pedido.
          mesa_numero: 7, // Número de mesa asignada.
          cliente: { email: 'private@example.com' }, // Correo privado que la ruta debe ocultar.
          // Inicia la lista de productos del pedido.
          items: [
            // Inicia el único producto del pedido.
            {
              nombre: 'Plato', // Nombre del producto.
              cantidad: 1, // Cantidad pedida.
              precio_unitario: '12.00', // Precio de cada unidad.
              subtotal: '12.00', // Subtotal de la línea.
            }, // Cierra el producto del pedido.
          ], // Cierra la lista de productos.
        }, // Cierra los datos públicos del pedido creado.
      } // Cierra el objeto devuelto por createOrder.
    }, // Cierra la implementación de createOrder.
    // Simula la búsqueda de un pedido por su código de seguimiento.
    findTrackedOrder: async (trackingCode) => ({
      codigo: 'W-ABC', // Código visible del pedido encontrado.
      estado: 'pendiente', // Estado del pedido encontrado.
      trackingCode, // Código de seguimiento recibido.
    }), // Cierra el objeto devuelto por findTrackedOrder.
    // Simula el envío de una reseña asociada al código de seguimiento.
    submitTrackedReview: async (trackingCode, review) => ({
      created: true, // Indica que la reseña fue creada.
      review: { id: 'review-1', ...review }, // Devuelve la reseña con un identificador asignado.
      trackingCode, // Código de seguimiento recibido.
    }), // Cierra el objeto devuelto por submitTrackedReview.
  } // Cierra el objeto de servicio simulado.
  const app = express() // Crea una aplicación Express para las pruebas.
  app.use(express.json()) // Habilita el análisis automático de cuerpos JSON.
  // Monta el router del storefront bajo el prefijo de la API pública.
  app.use(
    '/api/storefront', // Establece el prefijo de URL para todas las rutas del storefront.
    // Construye el router inyectando el servicio y la función de emisión.
    storefrontRouter.createStorefrontRouter({
      storefrontService: service, // Inyecta el servicio simulado usado por la prueba.
      emitToRoleFn: (...args) => emissions.push(args), // Registra los eventos emitidos por rol.
    }), // Cierra la configuración del router.
  ) // Cierra el montaje del router en la aplicación.

  const server = http.createServer(app) // Crea el servidor HTTP que atiende la aplicación.
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)) // Escucha en un puerto aleatorio y espera a que esté listo.
  // Registra el cierre del servidor para que no quede abierto al terminar la prueba.
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve())) // Cierra el servidor y rechaza o resuelve según el error.
  })) // Cierra el registro de limpieza del servidor.
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/storefront` // Construye la URL base con el puerto asignado.

  const productsResponse = await fetch(`${baseUrl}/products`) // Solicita el catálogo público de productos.
  assert.equal(productsResponse.status, 200) // Comprueba que la respuesta sea exitosa.
  assert.equal((await productsResponse.json()).products[0].id, 'product-1') // Comprueba que se devuelva el producto simulado.

  // Envía una solicitud para resolver una mesa a partir de su token QR.
  const tableResponse = await fetch(`${baseUrl}/tables/resolve`, {
    method: 'POST', // Usa el método POST para enviar el token.
    headers: { 'Content-Type': 'application/json' }, // Indica que el cuerpo está en formato JSON.
    body: JSON.stringify({ token: 'b'.repeat(64) }), // Serializa un token simulado de 64 caracteres.
  }) // Cierra la solicitud de resolución de mesa.
  assert.equal((await tableResponse.json()).numero, 7) // Comprueba que se devuelva el número de mesa resuelto.

  const idempotencyKey = 'a0b1c2d3-e4f5-4a67-8b90-1234567890ab' // Clave idempotente reutilizada en dos solicitudes.
  // Define una función que envía dos veces el mismo pedido con la misma clave.
  const sendOrder = () =>
    // Ejecuta la solicitud HTTP de creación de pedido.
    fetch(`${baseUrl}/orders`, {
      method: 'POST', // Usa el método POST para crear el pedido.
      // Inicia las cabeceras de la solicitud.
      headers: {
        'Content-Type': 'application/json', // Indica que el cuerpo está en formato JSON.
        'Idempotency-Key': idempotencyKey, // Envía la clave de idempotencia a probar.
      }, // Cierra las cabeceras de la solicitud.
      body: JSON.stringify({ items: [] }), // Serializa un pedido sin productos.
    }) // Cierra la solicitud de creación de pedido.
  const firstOrder = await sendOrder() // Envía la primera solicitud de creación de pedido.
  const firstOrderBody = await firstOrder.json() // Lee el cuerpo JSON de la primera respuesta.
  assert.equal(firstOrder.status, 201) // Comprueba que la primera solicitud creara el pedido.
  assert.equal(firstOrderBody.trackingCode, 'a'.repeat(64)) // Comprueba que se devuelva el código de seguimiento.
  assert.equal('cliente' in firstOrderBody, false) // Comprueba que no se filtre el correo privado del cliente.

  const replay = await sendOrder() // Envía la misma solicitud para probar idempotencia.
  assert.equal(replay.status, 200) // Comprueba que el reintento devuelva una respuesta 200.
  assert.deepEqual(calls, [idempotencyKey, idempotencyKey]) // Comprueba que la clave llegara al servicio en ambas llamadas.
  // Verifica que solo se notifique a los roles esperados al crear el pedido.
  assert.deepEqual(
    emissions.map(([role, event]) => [role, event]), // Reduce cada emisión a su rol y evento.
    // Inicia la lista de emisiones esperadas.
    [
      ['cajero', 'orders:created'], // Notificación esperada para el rol cajero.
      ['admin', 'orders:created'], // Notificación esperada para el rol administrador.
    ], // Cierra la lista de emisiones esperadas.
  ) // Cierra la comparación de emisiones.

  // Envía una solicitud de búsqueda de pedido por código de seguimiento.
  const lookup = await fetch(`${baseUrl}/orders/lookup`, {
    method: 'POST', // Usa el método POST para enviar el código.
    headers: { 'Content-Type': 'application/json' }, // Indica que el cuerpo está en formato JSON.
    body: JSON.stringify({ trackingCode: 'a'.repeat(64) }), // Serializa el código de seguimiento simulado.
  }) // Cierra la solicitud de búsqueda de pedido.
  assert.equal((await lookup.json()).estado, 'pendiente') // Comprueba que se devuelva el estado del pedido.

  // Envía una solicitud para calificar el pedido mediante su código de seguimiento.
  const reviewResponse = await fetch(
    `${baseUrl}/orders/${'a'.repeat(64)}/review`, // Apunta al endpoint de reseñas del pedido.
    // Inicia la configuración de la solicitud HTTP.
    {
      method: 'POST', // Usa el método POST para registrar la reseña.
      headers: { 'Content-Type': 'application/json' }, // Indica que el cuerpo está en formato JSON.
      body: JSON.stringify({ calificacion: 5, comentario: 'Excelente' }), // Serializa la calificación y el comentario.
    }, // Cierra la configuración de la solicitud.
  ) // Cierra la llamada a fetch.
  const reviewBody = await reviewResponse.json() // Lee el cuerpo JSON de la respuesta de reseña.
  assert.equal(reviewResponse.status, 201) // Comprueba que la reseña se creara correctamente.
  assert.equal(reviewBody.review.calificacion, 5) // Comprueba que se devuelva la calificación registrada.
}) // Cierra la prueba de rutas públicas del storefront.
