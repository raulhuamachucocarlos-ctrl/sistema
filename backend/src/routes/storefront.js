const express = require('express') // Carga Express para crear el enrutador de la tienda.
const { createRateLimit } = require('../middleware/rateLimit') // Importa la fábrica de limitadores de peticiones.
const { createStorefrontOrders, StorefrontError } = require('../services/storefrontOrders') // Trae el servicio de pedidos web y su error específico.
const { emitToRole, emitToOrderTracking } = require('../socket') // Obtiene las funciones para emitir eventos por Socket.IO.
const { hashOpaqueToken } = require('../utils/storefrontTokens') // Importa el hashing de tokens opacos de seguimiento.

const service = createStorefrontOrders() // Crea la instancia predeterminada del servicio de tienda.

// Fábrica del enrutador que permite inyectar dependencias en pruebas.
function createStorefrontRouter({
  // Servicio usado para cargar productos y gestionar pedidos.
  storefrontService = service,
  // Función inyectada para avisar a un rol por socket.
  emitToRoleFn = emitToRole,
  // Función inyectada para avisar al cliente por su token de seguimiento.
  emitToOrderTrackingFn = emitToOrderTracking,
// Cierra la desestructuración, aplica valores por defecto y abre la función.
} = {}) {
  const router = express.Router() // Construye el enrutador dentro de la fábrica.
  const orderLimit = createRateLimit({ windowMs: 60_000, max: 20 }) // Limita a 20 pedidos por minuto.
  const lookupLimit = createRateLimit({ windowMs: 15 * 60_000, max: 120 }) // Limita a 120 consultas cada 15 minutos.
  const reviewLimit = createRateLimit({ windowMs: 15 * 60_000, max: 5 }) // Limita a 5 reseñas cada 15 minutos.

  // Define el GET '/products' que entrega el menú de la tienda.
  router.get('/products', async (_req, res) => {
    // Intenta cargar el catálogo y responde con éxito si funciona.
    try {
      res.json(await storefrontService.loadProducts()) // Devuelve los productos obtenidos del servicio.
    // Captura errores al cargar el menú.
    } catch (error) {
      console.error('Error al listar productos de la tienda:', error) // Registra en consola el fallo al listar productos.
      res.status(500).json({ message: 'Error al cargar el menú' }) // Responde error 500 al cliente.
    } // cierra el bloque try/catch de productos.
  }) // cierra el registro de la ruta '/products'.

  // Define el POST que valida el token QR de una mesa.
  router.post('/tables/resolve', lookupLimit, async (req, res) => {
    // Intenta resolver la mesa con el token recibido.
    try {
      // Comprueba que el cuerpo tenga exactamente un campo token válido.
      if (
        // Rechaza la petición cuando no hay cuerpo.
        !req.body ||
        // Exige que el cuerpo contenga una sola propiedad.
        Object.keys(req.body).length !== 1 ||
        typeof req.body.token !== 'string' // Exige que token sea de tipo texto.
      ) {
        // Cierra la condición y abre el bloque de petición inválida.
        return res.status(400).json({ message: 'Código QR no válido' }) // Devuelve 400 cuando el QR no es válido.
      } // cierra la validación del cuerpo.
      res.json(await storefrontService.resolveTable(req.body.token)) // Responde con la mesa asociada al token.
    // Captura errores al validar la mesa.
    } catch (error) {
      // Detecta errores controlados del servicio de tienda.
      if (error instanceof StorefrontError) {
        return res.status(error.status).json({ message: error.message }) // Devuelve el estado y mensaje definidos por el servicio.
      } // cierra la rama de errores controlados.
      // Detecta errores de columna o tabla inexistente en PostgreSQL.
      if (error.code === '42703' || error.code === '42P01') {
        return res.status(503).json({ message: 'La migración de tienda aún no está aplicada' }) // Informa que falta aplicar la migración.
      } // cierra la rama de error de esquema.
      console.error('Error al validar QR de mesa:', error) // Registra cualquier otro error al validar el QR.
      return res.status(500).json({ message: 'Error al validar la mesa' }) // Responde error 500 inesperado.
    } // cierra el bloque try/catch de la mesa.
  }) // cierra el registro de '/tables/resolve'.

  // Define el POST '/orders' con límite de frecuencia para crear pedidos.
  router.post('/orders', orderLimit, async (req, res) => {
    // Intenta crear el pedido web y notificar a los roles.
    try {
      // Invoca al servicio con el cuerpo y la clave de idempotencia.
      const result = await storefrontService.createOrder(
        // Envía los datos del pedido al servicio.
        req.body,
        // Envía la cabecera que evita duplicar pedidos.
        req.get('Idempotency-Key'),
      ) // cierra la llamada a createOrder.

      // Solo notifica cuando el pedido fue creado realmente.
      if (result.created) {
        // Recorre los roles que deben enterarse del pedido.
        for (const role of ['cajero', 'admin']) {
          // Intenta emitir el evento a cada rol por separado.
          try {
            emitToRoleFn(role, 'orders:created', result.order) // Avisa al rol del nuevo pedido creado.
          // Captura fallos al notificar a este rol.
          } catch (error) {
            // Prepara el registro del error de notificación.
            console.error(
              // Mensaje de error que incluye el rol afectado.
              `Pedido web guardado, pero falló la notificación al rol ${role}:`,
              // Adjunta el error original al registro.
              error,
            ) // cierra console.error.
          } // cierra el catch de notificación por rol.
        } // cierra el bucle de roles.
      } // cierra la condición de pedido creado.

      const order = result.order // Toma el pedido devuelto por el servicio.
      // Responde 201 si se creó o 200 si ya existía, con el detalle.
      return res.status(result.created ? 201 : 200).json({
        // Incluye el código público del pedido.
        codigo: order.codigo,
        // Incluye el estado actual del pedido.
        estado: order.estado,
        // Incluye el importe total del pedido.
        total: order.total,
        // Incluye la fecha de creación del pedido.
        created_at: order.created_at,
        // Incluye el número de mesa asociado.
        mesa_numero: order.mesa_numero,
        // Convierte cada item en un objeto de respuesta resumido.
        items: order.items.map((item) => ({
          // Nombre del producto pedido.
          nombre: item.nombre,
          // Unidades solicitadas de ese producto.
          cantidad: item.cantidad,
          // Precio unitario del producto.
          precio_unitario: item.precio_unitario,
          // Subtotal calculado para el item.
          subtotal: item.subtotal,
        // cierra el objeto de cada item y el map; agrega la lista items.
        })),
        // Incluye el token opaco de seguimiento del pedido.
        trackingCode: result.trackingCode,
      }) // cierra el cuerpo JSON de la respuesta.
    // Captura errores al crear el pedido web.
    } catch (error) {
      // Maneja errores de validación del servicio.
      if (error instanceof StorefrontError) {
        return res.status(error.status).json({ message: error.message }) // Devuelve el estado y mensaje del error controlado.
      } // cierra la rama de error controlado.
      // Detecta errores de esquema por migración pendiente.
      if (error.code === '42703' || error.code === '42P01') {
        return res.status(503).json({ message: 'La migración de tienda aún no está aplicada' }) // Responde 503 si falta la migración.
      } // cierra la rama de error de esquema.
      console.error('Error al crear pedido web:', error) // Registra errores no controlados al crear el pedido.
      return res.status(500).json({ message: 'No se pudo registrar el pedido' }) // Informa error 500 al cliente.
    } // cierra el bloque try/catch de creación.
  }) // cierra el registro de '/orders'.

  
  // Define el POST que simula el pago de un pedido con token de seguimiento.
  router.post('/orders/:trackingCode/simulate-payment', orderLimit, async (req, res) => {
    // Intenta registrar la simulación y emitir los eventos correspondientes.
    try {
      // Valida que el cuerpo contenga solo un resultado permitido.
      if (
        // Rechaza la petición si falta el cuerpo.
        !req.body ||
        // Exige una única propiedad en el cuerpo.
        Object.keys(req.body).length !== 1 ||
        !['aprobado', 'rechazado'].includes(req.body.resultado) // Acepta solo resultado aprobado o rechazado.
      ) {
        // Cierra la condición y abre el bloque de resultado inválido.
        return res.status(400).json({ message: 'Resultado de simulación no válido' }) // Devuelve 400 si el resultado no es válido.
      } // cierra la validación del resultado.

      // Ejecuta la simulación con el token y el resultado elegido.
      const result = await storefrontService.simulatePayment(
        // Pasa el token de seguimiento de la ruta.
        req.params.trackingCode,
        // Pasa el resultado aprobado o rechazado.
        req.body.resultado,
      ) // cierra la llamada a simulatePayment.

      // Notifica solo pagos aprobados, con pedido y no repetidos.
      if (result.resultado === 'aprobado' && result.order && !result.replayed) {
        // Intenta avisar al cliente mediante el canal de seguimiento.
        try {
          // Emite el evento de estado al token de seguimiento.
          emitToOrderTrackingFn(
            // Hash del token para identificar el canal del cliente.
            hashOpaqueToken(req.params.trackingCode),
            // Nombre del evento de cambio de estado.
            'storefront:order-status',
            // Prepara el objeto con los datos del nuevo estado.
            {
              // Estado actualizado del pedido.
              estado: result.order.estado,
              // Fecha de la última actualización del pedido.
              updated_at: result.order.updated_at,
            // cierra el objeto de datos del evento.
            },
          ) // cierra la emisión al canal de seguimiento.
        // Captura fallos al actualizar al cliente por socket.
        } catch (error) {
          // Prepara el registro del error de actualización.
          console.error(
            // Mensaje que indica que el pago se guardó pero el aviso falló.
            'Pago simulado guardado, pero falló la actualización del cliente:',
            // Adjunta el error producido al emitir el evento.
            error,
          ) // cierra console.error.
        } // cierra el catch de seguimiento.

        // Recorre los roles que deben conocer el pago registrado.
        for (const role of ['cajero', 'admin']) {
          // Intenta notificar el pago a cada rol.
          try {
            emitToRoleFn(role, 'payments:created', result.order.payment) // Avisa del nuevo pago al rol actual.
            emitToRoleFn(role, 'orders:updated', result.order) // Avisa del pedido actualizado al rol actual.
          // Captura errores al notificar al rol.
          } catch (error) {
            // Registra el fallo indicando el rol afectado.
            console.error(`Error notificando pago web al rol ${role}:`, error)
          } // cierra el catch de notificación de pago.
        } // cierra el bucle de roles.

        // Intenta avisar a cocina sobre el pedido pagado.
        try {
          emitToRoleFn('cocina', 'orders:kitchen', result.order) // Envía el pedido a la cola de cocina.
        // Captura errores al notificar a cocina.
        } catch (error) {
          console.error('Error notificando pedido web a cocina:', error) // Registra el fallo de la notificación a cocina.
        } // cierra el catch de cocina.
      } // cierra la condición de pago aprobado.

      // Devuelve el resultado de la simulación con datos del pedido.
      return res.json({
        // Resultado de la simulación: aprobado o rechazado.
        resultado: result.resultado,
        // Código público del pedido simulado.
        codigo: result.order.codigo,
        // Estado del pedido tras la simulación.
        estado: result.order.estado,
        // Total del pedido tras la simulación.
        total: result.order.total,
      }) // cierra el cuerpo JSON de la respuesta.
    // Captura errores al simular el pago.
    } catch (error) {
      // Maneja errores controlados del servicio.
      if (error instanceof StorefrontError) {
        return res.status(error.status).json({ message: error.message }) // Devuelve el estado y mensaje del error controlado.
      } // cierra la rama de error controlado.
      console.error('Error al simular pago web:', error) // Registra errores no controlados de la simulación.
      return res.status(500).json({ message: 'No se pudo procesar el pago simulado' }) // Informa error 500 al cliente.
    } // cierra el bloque try/catch de la simulación.
  }) // cierra el registro de la simulación de pago.

  // Define el POST para enviar la calificación de un pedido con seguimiento.
  router.post('/orders/:trackingCode/review', reviewLimit, async (req, res) => {
    // Intenta guardar la reseña asociada al pedido.
    try {
      // Llama al servicio con el token y los datos de la reseña.
      const result = await storefrontService.submitTrackedReview(
        // Pasa el token de seguimiento de la ruta.
        req.params.trackingCode,
        // Pasa el cuerpo con la calificación y comentario.
        req.body,
      ) // cierra la llamada a submitTrackedReview.
      return res.status(result.created ? 201 : 200).json(result) // Devuelve 201 si se creó o 200 si ya existía.
    // Captura errores al guardar la reseña.
    } catch (error) {
      // Detecta errores controlados del servicio de reseñas.
      if (error instanceof StorefrontError) {
        return res.status(error.status).json({ message: error.message }) // Devuelve el estado y mensaje del error controlado.
      } // cierra la rama de error controlado.
      // Detecta errores de esquema por migración de reseñas pendiente.
      if (error.code === '42703' || error.code === '42P01') {
        return res.status(503).json({ message: 'La migración de reseñas aún no está aplicada' }) // Informa que falta la migración de reseñas.
      } // cierra la rama de error de esquema.
      console.error('Error al guardar la calificación del pedido:', error) // Registra otros errores al guardar la calificación.
      return res.status(500).json({ message: 'No se pudo guardar la calificación' }) // Informa error 500 al cliente.
    } // cierra el bloque try/catch de la reseña.
  }) // cierra el registro de la ruta de reseña.

  // Define el POST para consultar un pedido por su token de seguimiento.
  router.post('/orders/lookup', lookupLimit, async (req, res) => {
    // Intenta localizar el pedido y devolver su estado.
    try {
      // Valida que el cuerpo tenga un único campo trackingCode texto.
      if (
        // Rechaza la petición cuando no hay cuerpo.
        !req.body ||
        // Exige que el cuerpo contenga una sola propiedad.
        Object.keys(req.body).length !== 1 ||
        typeof req.body.trackingCode !== 'string' // Exige que trackingCode sea de tipo texto.
      ) {
        // Cierra la condición y abre el bloque de petición inválida.
        return res.status(404).json({ message: 'Pedido no encontrado' }) // Devuelve 404 si la petición no es válida.
      } // cierra la validación del cuerpo.
      res.json(await storefrontService.findTrackedOrder(req.body.trackingCode)) // Responde con el pedido encontrado por su token.
    // Captura errores al consultar el seguimiento.
    } catch (error) {
      // Detecta errores controlados del servicio.
      if (error instanceof StorefrontError) {
        return res.status(error.status).json({ message: error.message }) // Devuelve el estado y mensaje del error controlado.
      } // cierra la rama de error controlado.
      // Detecta errores de esquema por migración pendiente.
      if (error.code === '42703' || error.code === '42P01') {
        return res.status(503).json({ message: 'La migración de tienda aún no está aplicada' }) // Informa que falta la migración.
      } // cierra la rama de error de esquema.
      console.error('Error al consultar seguimiento:', error) // Registra otros errores al consultar el pedido.
      return res.status(500).json({ message: 'Error al consultar el pedido' }) // Informa error 500 al cliente.
    } // cierra el bloque try/catch de la consulta.
  }) // cierra el registro de '/orders/lookup'.

  return router // Devuelve el enrutador ya configurado.
} // cierra la función createStorefrontRouter.

const router = createStorefrontRouter({ storefrontService: service }) // Crea la instancia principal con el servicio real.
router.createStorefrontRouter = createStorefrontRouter // Expone la fábrica para pruebas o inicialización personalizada.

module.exports = router // Exporta el enrutador principal de la tienda.
