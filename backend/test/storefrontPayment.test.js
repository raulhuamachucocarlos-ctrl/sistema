
const assert = require('node:assert/strict') // Carga el módulo de aserciones estrictas de Node.
const http = require('node:http') // Carga el módulo HTTP para levantar un servidor de prueba.
const express = require('express') // Carga Express para montar el router del storefront.
const test = require('node:test') // Carga el corredor de pruebas nativo de Node.
const storefrontRouter = require('../src/routes/storefront') // Carga el router de rutas públicas del storefront.
const { hashOpaqueToken } = require('../src/utils/storefrontTokens') // Carga la función para hashear el código de seguimiento.

const TRACKING_CODE = 'a'.repeat(64) // Define un código de seguimiento simulado de 64 caracteres.

// Crea un servidor HTTP de prueba con el servicio simulado y registra los eventos emitidos.
async function startServer(t, service, emissions = []) {
  const app = express() // Crea una aplicación Express para las pruebas.
  app.use(express.json()) // Habilita el análisis automático de cuerpos JSON.
  // Monta el router del storefront bajo el prefijo de la API pública.
  app.use(
    '/api/storefront', // Establece el prefijo de URL para todas las rutas del storefront.
    // Construye el router inyectando el servicio y las funciones de emisión.
    storefrontRouter.createStorefrontRouter({
      storefrontService: service, // Inyecta el servicio simulado usado por la prueba.
      emitToRoleFn: (...args) => emissions.push(args), // Registra los eventos emitidos por rol.
      emitToOrderTrackingFn: (...args) => emissions.push(['tracking', ...args]), // Registra los eventos de seguimiento con etiqueta tracking.
    }), // Cierra la configuración del router.
  ) // Cierra el montaje del router en la aplicación.

  const server = http.createServer(app) // Crea el servidor HTTP que atiende la aplicación.
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)) // Escucha en un puerto aleatorio de localhost y espera a que esté listo.

  // Registra el cierre del servidor para que no quede abierto al terminar la prueba.
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve())) // Cierra el servidor y rechaza o resuelve según el error.
  })) // Cierra el registro de limpieza del servidor.

  return `http://127.0.0.1:${server.address().port}/api/storefront` // Devuelve la URL base con el puerto asignado dinámicamente.
} // Cierra la función auxiliar startServer.

// Prueba que un pago simulado aprobado confirme el pedido y notifique a cocina.
test('pago simulado aprobado confirma el pedido y notifica a cocina', async (t) => {
  const calls = [] // Acumula las llamadas recibidas por el servicio simulado.
  const emissions = [] // Acumula los eventos emitidos por el router.

  // Define un servicio simulado que aprueba el pago y devuelve el pedido actualizado.
  const service = {
    // Simula el pago y guarda los argumentos recibidos para verificarlos después.
    simulatePayment: async (trackingCode, outcome) => {
      calls.push({ trackingCode, outcome }) // Guarda el código de seguimiento y el resultado solicitado.
      // Devuelve la respuesta de un pago aprobado con sus datos de pedido.
      return {
        resultado: 'aprobado', // Indica que el pago fue aprobado.
        // Inicia los datos del pedido confirmado.
        order: {
          codigo: 'W-ABC', // Código visible del pedido.
          estado: 'pagado', // Estado al que pasó el pedido tras el pago.
          total: '12.00', // Total del pedido.
          updated_at: '2026-11-29T00:00:00.000Z', // Fecha de actualización del pedido.
          payment: { id: 'payment-test' }, // Datos del pago registrado.
        }, // Cierra los datos del pedido confirmado.
      } // Cierra el objeto devuelto por simulatePayment.
    }, // Cierra la implementación de simulatePayment.
  } // Cierra el objeto de servicio simulado.

  const baseUrl = await startServer(t, service, emissions) // Levanta el servidor con el servicio simulado.
  // Envía la solicitud HTTP para simular un pago aprobado.
  const response = await fetch(
    `${baseUrl}/orders/${TRACKING_CODE}/simulate-payment`, // Apunta al endpoint de pago simulado del pedido.
    // Inicia la configuración de la solicitud HTTP.
    {
      method: 'POST', // Usa el método POST para enviar el resultado del pago.
      headers: { 'Content-Type': 'application/json' }, // Indica que el cuerpo está en formato JSON.
      body: JSON.stringify({ resultado: 'aprobado' }), // Serializa el resultado aprobado como JSON.
    }, // Cierra la configuración de la solicitud.
  ) // Cierra la llamada a fetch.

  assert.equal(response.status, 200) // Comprueba que la respuesta HTTP sea exitosa.
  assert.equal((await response.json()).estado, 'pagado') // Comprueba que el pedido se devuelva como pagado.
  // Verifica que el servicio haya recibido exactamente una llamada con los argumentos esperados.
  assert.deepEqual(calls, [
    { trackingCode: TRACKING_CODE, outcome: 'aprobado' }, // Comprueba el código y el resultado recibidos.
  ]) // Cierra la comparación de llamadas.
  // Verifica que se haya emitido una sola notificación a cocina.
  assert.equal(
    emissions.filter(([, event]) => event === 'orders:kitchen').length, // Cuenta los eventos dirigidos a cocina.
    1, // Exige que sea exactamente uno.
  ) // Cierra la comprobación de la notificación a cocina.
  // Busca entre las emisiones el evento de seguimiento del pedido.
  const trackingEvent = emissions.find(
    (emission) => emission[0] === 'tracking', // Selecciona la emisión etiquetada como tracking.
  ) // Cierra la búsqueda del evento de seguimiento.
  // Compara el evento de seguimiento con el valor esperado.
  assert.deepEqual(trackingEvent, [
    'tracking', // Identifica el canal de seguimiento.
    hashOpaqueToken(TRACKING_CODE), // Comprueba que se use el hash del código, no el código en claro.
    'storefront:order-status', // Nombre del evento de cambio de estado.
    { // Inicia los datos del evento de seguimiento.
      estado: 'pagado', // Estado informado al cliente.
      updated_at: '2026-11-29T00:00:00.000Z', // Fecha de actualización informada.
    }, // Cierra los datos del evento.
  ]) // Cierra la comparación del evento de seguimiento.
}) // Cierra la prueba de pago aprobado.

// Prueba que un pago simulado rechazado deje el pedido en estado pendiente.
test('pago simulado rechazado mantiene el pedido pendiente', async (t) => {
  const emissions = [] // Acumula los eventos emitidos durante la prueba.

  // Define un servicio simulado que rechaza el pago y devuelve el pedido sin cambiar.
const service = {
  // Simula un pago rechazado devolviendo directamente el resultado.
  simulatePayment: async () => ({
    resultado: 'rechazado', // Indica que el pago fue rechazado.
    // Inicia los datos del pedido que permanece pendiente.
    order: {
      codigo: 'W-ABC', // Código visible del pedido.
      estado: 'pendiente', // Estado que se mantiene tras el rechazo.
      total: '12.00', // Total del pedido.
    }, // Cierra los datos del pedido pendiente.
  }), // Cierra el objeto devuelto por simulatePayment.
} // Cierra el objeto de servicio simulado.

  const baseUrl = await startServer(t, service, emissions) // Levanta el servidor con el servicio que rechaza el pago.
  // Envía la solicitud HTTP para simular un pago rechazado.
  const response = await fetch(
    `${baseUrl}/orders/${TRACKING_CODE}/simulate-payment`, // Apunta al endpoint de pago simulado del pedido.
    // Inicia la configuración de la solicitud HTTP.
    {
      method: 'POST', // Usa el método POST para enviar el resultado del pago.
      headers: { 'Content-Type': 'application/json' }, // Indica que el cuerpo está en formato JSON.
      body: JSON.stringify({ resultado: 'rechazado' }), // Serializa el resultado rechazado como JSON.
    }, // Cierra la configuración de la solicitud.
  ) // Cierra la llamada a fetch.

  assert.equal(response.status, 200) // Comprueba que la respuesta HTTP sea exitosa.
  assert.equal((await response.json()).estado, 'pendiente') // Comprueba que el pedido siga pendiente.
  // Verifica que no se haya enviado ninguna notificación a cocina.
  assert.equal(
    emissions.filter(([, event]) => event === 'orders:kitchen').length, // Cuenta los eventos dirigidos a cocina.
    0, // Exige que no haya ninguno.
  ) // Cierra la comprobación de ausencia de notificación.
}) // Cierra la prueba de pago rechazado.

// Prueba que reintentar un pago ya confirmado no vuelva a notificar a cocina.
test('reintentar un pago ya confirmado no vuelve a notificar a cocina', async (t) => {
  const emissions = [] // Acumula los eventos emitidos durante la prueba.
  // Define un servicio simulado que marca la respuesta como un pago ya registrado.
  const service = {
    // Simula un pago aprobado que en realidad es un reintento.
    simulatePayment: async () => ({
      resultado: 'aprobado', // Indica que el resultado final es aprobado.
      replayed: true, // Marca que se devolvió un pago existente en lugar de insertar uno nuevo.
      // Inicia los datos del pedido ya pagado.
      order: {
        codigo: 'W-ABC', // Código visible del pedido.
        estado: 'pagado', // Estado confirmado del pedido.
        total: '12.00', // Total del pedido.
        payment: { id: 'payment-test' }, // Datos del pago ya existente.
      }, // Cierra los datos del pedido pagado.
    }), // Cierra el objeto devuelto por simulatePayment.
  } // Cierra el objeto de servicio simulado.

  const baseUrl = await startServer(t, service, emissions) // Levanta el servidor con el servicio de reintento.
  // Envía una segunda solicitud de pago con el mismo resultado aprobado.
  const response = await fetch(
    `${baseUrl}/orders/${TRACKING_CODE}/simulate-payment`, // Apunta al endpoint de pago simulado del pedido.
    // Inicia la configuración de la solicitud HTTP.
    {
      method: 'POST', // Usa el método POST para enviar el resultado del pago.
      headers: { 'Content-Type': 'application/json' }, // Indica que el cuerpo está en formato JSON.
      body: JSON.stringify({ resultado: 'aprobado' }), // Serializa el resultado aprobado como JSON.
    }, // Cierra la configuración de la solicitud.
  ) // Cierra la llamada a fetch.

  assert.equal(response.status, 200) // Comprueba que la respuesta HTTP sea exitosa.
  assert.equal((await response.json()).estado, 'pagado') // Comprueba que el pedido se devuelva como pagado.
  assert.equal(emissions.length, 0) // Comprueba que no se emitiera ningún evento al reintentar.
}) // Cierra la prueba de reintento de pago.
