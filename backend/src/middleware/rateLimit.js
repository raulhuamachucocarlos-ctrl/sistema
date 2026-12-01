// Crea un limitador de peticiones con ventana fija por cliente //
function createRateLimit({ windowMs, max }) {
  const clients = new Map() // Mapa de contadores por dirección de cliente //
  let requestsSinceCleanup = 0 // Cantidad de peticiones desde la última limpieza //

  // Devuelve el middleware que aplica el límite por petición //
  return function rateLimit(req, res, next) {
    const now = Date.now() // Marca de tiempo actual en milisegundos //
    const key = req.ip || req.socket.remoteAddress || 'unknown' // Identifica al cliente por IP //
    let client = clients.get(key) // Busca el registro de contador del cliente //

    // Inicia una nueva ventana si no hay registro o si ya venció //
    if (!client || client.resetAt <= now) {
      client = { count: 0, resetAt: now + windowMs } // Reinicia el contador y marca el fin de ventana //
      clients.set(key, client) // Guarda el registro actualizado en el mapa //
    } // Cierra la inicialización de la ventana //

    // Comprueba si se agotó el cupo de peticiones //
    if (client.count >= max) {
      res.set('Retry-After', String(Math.ceil((client.resetAt - now) / 1000))) // Indica los segundos de espera //
      return res.status(429).json({ message: 'Demasiadas solicitudes. Intenta más tarde.' }) // Responde 429 y corta la cadena //
    } // Cierra el bloque de revisión del cupo //

    client.count += 1 // Incrementa el contador de la ventana actual //
    requestsSinceCleanup += 1 // Incrementa el contador global de limpieza //

    // Depura registros vencidos cada mil peticiones //
    if (requestsSinceCleanup >= 1000) {
      // Recorre todos los clientes registrados para depurarlos //
      for (const [clientKey, entry] of clients) {
        if (entry.resetAt <= now) clients.delete(clientKey) // Elimina solo las ventanas ya vencidas //
      } // Cierra el recorrido de limpieza //
      requestsSinceCleanup = 0 // Reinicia el disparador de limpieza //
    } // Cierra el bloque de limpieza periódica //

    return next() // Deja pasar la petición dentro del límite //
  } // Cierra el middleware rateLimit //
} // Cierra createRateLimit //

module.exports = { createRateLimit } // Exporta la fábrica del limitador //
