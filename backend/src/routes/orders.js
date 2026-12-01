// Pedidos: creación y cambio de estados (cocina / mozo / caja) //
const express = require('express'); // Carga Express para definir las rutas HTTP.
const pool = require('../db/pool'); // Importa el pool de conexiones con la base de datos.
const { authenticate, authorize } = require('../middleware/auth'); // Trae los middlewares de autenticación y autorización por rol.
const { generateOrderCode } = require('../utils/orderCode'); // Importa el generador de códigos de pedido.
// Importa los emisores de eventos; la lista continúa en las líneas siguientes.
const {
  emitToStaff, // Emite eventos a todo el personal conectado.
  emitToStaffExceptRole, // Emite eventos al personal excepto a un rol determinado.
  emitToRole, // Emite eventos únicamente a un rol.
  emitToOrderTracking, // Emite eventos a los clientes que siguen su pedido.
} = require('../socket'); // Cierra la importación desde el módulo de WebSocket.

const STATUS_TRANSITIONS = { // Mapa de transiciones de estado permitidas según el rol.
  pendiente: { cancelado: ['admin', 'cajero'] }, // Solo admin o cajero pueden cancelar un pedido pendiente.
  pagado: { en_cocina: ['admin', 'cocina'] }, // El pago pasa a cocina solo para admin o cocina.
  en_cocina: { listo: ['admin', 'cocina'] }, // Cocina marca el plato como listo.
  listo: { entregado: ['admin', 'mozo'] }, // El mozo entrega el plato ya listo.
}; // Cierra el mapa de transiciones de estado.

// Devuelve un pedido con sus ítems y datos de mesa/mozo/cajero //
async function getOrderDetail(id, database = pool) { // Busca un pedido y enriquece su detalle con ítems y usuarios.
  // Consulta el pedido; el literal siguiente trae también mesa, mozo y cajero.
  const { rows } = await database.query(
    // El literal une orders con dining_tables y users para completar el detalle.
    `SELECT o.*,
            t.numero AS mesa_numero,
            m.nombre AS mozo_nombre,
            c.nombre AS cajero_nombre
     FROM orders o
     LEFT JOIN dining_tables t ON t.id = o.table_id
     LEFT JOIN users m ON m.id = o.mozo_id
     LEFT JOIN users c ON c.id = o.cajero_id
     WHERE o.id = $1`,
    [id] // Pasa el id del pedido como parámetro enlazado.
  ); // Cierra la consulta principal del pedido.
  if (!rows[0]) return null; // Si no existe el pedido devuelve null.
  // Recupera los ítems del pedido ordenados por nombre.
  const items = await database.query(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY nombre', // Trae las líneas de ítems ordenadas alfabéticamente.
    [id] // Repite el id del pedido para filtrar sus ítems.
  ); // Cierra la consulta de ítems.
  return { ...rows[0], items: items.rows }; // Devuelve el pedido junto con su arreglo de ítems.
} // Cierra la función getOrderDetail.

function createOrdersRouter({ // Define la fábrica del enrutador con dependencias inyectables.
  database = pool, // Cliente de base de datos sustituible.
  emitToStaffFn = emitToStaff, // Función inyectable para notificar a todo el personal.
  emitToStaffExceptRoleFn = emitToStaffExceptRole, // Función inyectable para excluir a un rol de la notificación.
  emitToRoleFn = emitToRole, // Función inyectable para notificar a un rol concreto.
  emitToOrderTrackingFn = emitToOrderTracking, // Función inyectable para notificar el seguimiento del pedido.
} = {}) { // Cierra los parámetros por defecto e inicia el cuerpo de la fábrica.
const router = express.Router(); // Crea el enrutador de Express para las rutas de pedidos.
router.use(authenticate); // Exige autenticación en todas las rutas del enrutador.

// Lista pedidos (filtro por estado o lista de estados) //
router.get('/', async (req, res) => { // Registra el endpoint que lista pedidos con filtros opcionales.
  try { // Protege la consulta y la respuesta ante errores.
    const { estado, estados } = req.query; // Lee los filtros de estado enviados en la URL.
    const clauses = []; // Acumula condiciones SQL para el WHERE.
    const values = []; // Acumula los valores enlazados de esas condiciones.
    let i = 1; // Contador para numerar los marcadores $1, $2, etc.

    if (estado) { // Si se solicita filtrar por un único estado.
      clauses.push(`o.estado = $${i++}`); // Añade la condición con su marcador y avanza el contador.
      values.push(estado); // Guarda el estado solicitado como parámetro.
    } // Cierra el filtro por estado único.
    if (estados) { // Si se solicita filtrar por varios estados.
      const list = String(estados).split(','); // Convierte la cadena separada por comas en arreglo.
      clauses.push(`o.estado = ANY($${i++})`); // Añade una condición ANY con su marcador.
      values.push(list); // Guarda la lista de estados como parámetro.
    } // Cierra el filtro por lista de estados.
    if (req.user.rol === 'cocina') { // Cocina solo ve pedidos pagados o en cocina.
      // Ajusta la visibilidad de cocina exigiendo además un pago registrado.
      clauses.push(
        // El literal restringe estados y exige un pago registrado para cocina.
        `o.estado IN ('pagado', 'en_cocina')
         AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id)`
      ); // Cierra la condición de visibilidad para cocina.
    } // Cierra la restricción del rol cocina.

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''; // Compone el WHERE o lo deja vacío.
    // Ejecuta el listado; el literal siguiente selecciona pedidos con mesa y mozo.
    const { rows } = await database.query(
      // El literal aplica filtros, une tablas, ordena por fecha y limita los resultados.
      `SELECT o.*, t.numero AS mesa_numero, m.nombre AS mozo_nombre
       FROM orders o
       LEFT JOIN dining_tables t ON t.id = o.table_id
       LEFT JOIN users m ON m.id = o.mozo_id
       ${where}
       ORDER BY o.created_at DESC
       LIMIT 200`,
      values // Pasa los parámetros acumulados a la consulta.
    ); // Cierra la consulta de listado de pedidos.

    // Adjunta ítems a cada pedido //
    // Consulta los ítems de todos los pedidos en paralelo.
    const withItems = await Promise.all(
      // Recorre cada pedido para buscar sus ítems.
      rows.map(async (order) => {
        // Busca las líneas de ítems correspondientes a este pedido.
        const items = await database.query(
          'SELECT * FROM order_items WHERE order_id = $1', // Selecciona todas las líneas del pedido.
          [order.id] // Filtra por el identificador del pedido actual.
        ); // Cierra la consulta de ítems por pedido.
        return { ...order, items: items.rows }; // Devuelve el pedido con sus ítems adjuntos.
      }) // Cierra el mapa y la función asíncrona de cada pedido.
    ); // Cierra Promise.all de las consultas de ítems.

    res.json(withItems); // Envía la lista de pedidos con sus ítems.
  } catch (err) { // Captura errores durante el listado.
    console.error(err); // Registra el error en los logs.
    res.status(500).json({ message: 'Error al listar pedidos' }); // Responde con error interno.
  } // Cierra el bloque catch del listado.
}); // Cierra la ruta GET de listado de pedidos.

// Detalle de un pedido //
router.get('/:id', async (req, res) => { // Registra el endpoint que devuelve un pedido concreto.
  try { // Protege la consulta del detalle.
    if (req.user.rol === 'cocina') { // Cocina solo puede ver pedidos pagados o en cocina.
      // Verifica que el pedido esté visible para cocina y tenga pago registrado.
      const { rowCount } = await database.query(
        // El literal filtra por id, estado y existencia de pago para cocina.
        `SELECT 1 FROM orders o
         WHERE o.id = $1 AND o.estado IN ('pagado', 'en_cocina')
           AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id)`,
        [req.params.id] // Pasa el id del pedido solicitado.
      ); // Cierra la consulta de permisos de cocina.
      if (!rowCount) return res.status(404).json({ message: 'Pedido no encontrado' }); // Oculta el pedido si no cumple los filtros.
    } // Cierra la restricción del rol cocina.
    const order = await getOrderDetail(req.params.id, database); // Obtiene el pedido con ítems y datos relacionados.
    if (!order) return res.status(404).json({ message: 'Pedido no encontrado' }); // Responde 404 si no existe.
    res.json(order); // Devuelve el detalle completo del pedido.
  } catch { // Captura errores sin exponer detalles internos.
    res.status(500).json({ message: 'Error al obtener pedido' }); // Responde con error interno.
  } // Cierra el bloque catch del detalle.
}); // Cierra la ruta GET de detalle de pedido.

// Crea un pedido pendiente (antes del pago) //
router.post('/', authorize('admin', 'mozo', 'cajero'), async (req, res) => { // Permite crear pedidos a admin, mozo y cajero.
  const client = await database.connect(); // Toma un cliente dedicado para la transacción.
  try { // Inicia el manejo de errores de la creación del pedido.
    const { table_id, items = [], notas, tipo = 'mesa', mozo_id } = req.body; // Lee mesa, ítems, notas, tipo y mozo del cuerpo.
    if (!items.length) return res.status(400).json({ message: 'El pedido necesita ítems' }); // Rechaza pedidos sin ítems.

    await client.query('BEGIN'); // Inicia la transacción en base de datos.

    // Calcula subtotal validando productos disponibles //
    let subtotal = 0; // Acumula el importe total de las líneas del pedido.
    const prepared = []; // Guarda los ítems validados antes de insertarlos.
    for (const item of items) { // Recorre cada ítem solicitado por el cliente.
      // busca el producto; el literal siguiente filtra por su identificador.
      const { rows } = await client.query(
        'SELECT id, nombre, precio, disponible FROM products WHERE id = $1', // Consulta precio y disponibilidad del producto.
        [item.product_id] // Pasa el identificador del producto solicitado.
      ); // Cierra la consulta del producto.
      const product = rows[0]; // Toma el producto encontrado, si existe.
      if (!product || !product.disponible) { // Rechaza productos inexistentes o no disponibles.
        throw Object.assign(new Error(`Producto no disponible: ${item.product_id}`), { status: 400 }); // Lanza un error 400 con el producto fallido.
      } // Cierra la validación de disponibilidad.
      const cantidad = Number(item.cantidad) || 1; // Normaliza la cantidad, con 1 por defecto.
      const line = Number(product.precio) * cantidad; // Calcula el subtotal de esta línea.
      subtotal += line; // Suma la línea al subtotal del pedido.
      // Prepara el objeto de línea que se insertará en order_items.
      prepared.push({
        product_id: product.id, // Identificador del producto validado.
        nombre: product.nombre, // Nombre del producto validado.
        cantidad, // Cantidad normalizada solicitada.
        precio_unitario: product.precio, // Precio vigente del producto.
        subtotal: line, // Importe calculado para la línea.
        notas: item.notas || null, // Notas opcionales de la línea.
      }); // Cierra el objeto de línea preparada.
    } // Cierra el recorrido de ítems.

    const codigo = generateOrderCode(); // Genera el código único del pedido.
    // Inserta el pedido; el literal siguiente define columnas, valores y retorno.
    const { rows: orderRows } = await client.query(
      // El literal crea el pedido pendiente con subtotal y total iguales.
      `INSERT INTO orders (codigo, table_id, mozo_id, estado, tipo, notas, subtotal, total)
       VALUES ($1, $2, $3, 'pendiente', $4, $5, $6, $6)
       RETURNING *`,
      [codigo, table_id || null, mozo_id || req.user.id, tipo, notas || null, subtotal] // Pasa código, mesa, mozo, tipo, notas e importes.
    ); // Cierra la inserción del pedido.
    const order = orderRows[0]; // Toma el pedido recién creado.

    // Inserta cada línea del pedido //
    for (const item of prepared) { // Recorre las líneas ya validadas.
      // Inserta una línea en order_items con los datos preparados.
      await client.query(
        // El literal enumera las columnas de la línea y sus siete marcadores.
        `INSERT INTO order_items (order_id, product_id, nombre, cantidad, precio_unitario, subtotal, notas)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [order.id, item.product_id, item.nombre, item.cantidad, item.precio_unitario, item.subtotal, item.notas] // Pasa todos los valores de la línea.
      ); // Cierra la inserción de la línea de ítem.
    } // Cierra el recorrido de líneas preparadas.

    // Marca la mesa como ocupada //
    if (table_id) { // Solo si el pedido está asociado a una mesa.
      await client.query(`UPDATE dining_tables SET estado = 'ocupada' WHERE id = $1`, [table_id]); // Cambia la mesa a ocupada.
    } // Cierra la actualización de la mesa.

    await client.query('COMMIT'); // Confirma la transacción completa.
    const detail = await getOrderDetail(order.id, database); // Recupera el detalle final del pedido creado.
    emitToStaffExceptRoleFn('cocina', 'orders:created', detail); // Avisa al personal, excepto a cocina, del nuevo pedido.
    res.status(201).json(detail); // Devuelve el pedido creado con estado 201.
  } catch (err) { // Captura errores y revierte la transacción.
    await client.query('ROLLBACK'); // Deshace todos los cambios de la transacción.
    console.error(err); // Registra el error en los logs.
    res.status(err.status || 500).json({ message: err.message || 'Error al crear pedido' }); // Devuelve el error con su estado y mensaje.
  } finally { // Se ejecuta siempre tras éxito o error.
    client.release(); // Devuelve el cliente al pool de conexiones.
  } // Cierra try, catch y finally de la creación.
}); // Cierra la ruta POST de creación de pedido.

// Actualiza el estado del pedido según el rol //
router.patch('/:id/estado', authorize('admin', 'cocina', 'mozo', 'cajero'), async (req, res) => { // Permite cambiar estados a los roles del flujo.
  const client = await database.connect(); // Toma un cliente dedicado para la transacción.
  try { // Inicia el manejo de errores del cambio de estado.
    const { estado } = req.body; // Lee el nuevo estado solicitado.
    if (estado === 'pagado') { // El pago no se confirma por esta vía.
      // Devuelve el objeto de error que explica cómo confirmar el pago.
      return res.status(400).json({
        message: 'El pago solo se confirma mediante el registro del pago', // Indica que el pago llega desde su propio endpoint.
      }); // Cierra la respuesta de estado pagado rechazado.
    } // Cierra la validación de estado pagado.
    if (!['en_cocina', 'listo', 'entregado', 'cancelado'].includes(estado)) { // Valida los estados admitidos por la ruta.
      return res.status(400).json({ message: 'Estado inválido' }); // Rechaza estados desconocidos.
    } // Cierra la validación de estados admitidos.

    await client.query('BEGIN'); // Inicia la transacción del cambio de estado.
    const { rows: current } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.id]); // Bloquea el pedido para evitar cambios simultáneos.
    const order = current[0]; // Toma el estado actual del pedido bloqueado.
    if (!order) { // Si el pedido no existe.
      await client.query('ROLLBACK'); // Revierte la transacción antes de responder.
      return res.status(404).json({ message: 'Pedido no encontrado' }); // Informa que el pedido no existe.
    } // Cierra la validación de existencia del pedido.

    const rol = req.user.rol; // Obtiene el rol del usuario autenticado.
    const allowedRoles = STATUS_TRANSITIONS[order.estado]?.[estado]; // Consulta qué roles permiten la transición solicitada.
    if (!allowedRoles) { // Si la combinación de estados no está definida.
      await client.query('ROLLBACK'); // Revierte la transacción.
      // Devuelve el objeto con el detalle de la transición rechazada.
      return res.status(409).json({
        message: `Transición no permitida: ${order.estado} → ${estado}`, // Muestra el estado origen y el destino.
      }); // Cierra la respuesta de transición no permitida.
    } // Cierra la validación de transición definida.
    if (!allowedRoles.includes(rol)) { // Si el rol del usuario no está autorizado.
      await client.query('ROLLBACK'); // Revierte la transacción.
      return res.status(403).json({ message: 'Tu rol no puede realizar esta transición' }); // Responde con acceso prohibido.
    } // Cierra la validación de rol autorizado.

    // Comprueba que exista pago según el estado origen del pedido.
    const paymentCheck = await client.query(
      'SELECT EXISTS (SELECT 1 FROM payments WHERE order_id = $1) AS confirmed', // Indica si el pedido tiene un pago registrado.
      [order.id] // Filtra los pagos por el id del pedido.
    ); // Cierra la consulta de pago confirmado.
    const hasConfirmedPayment = paymentCheck.rows[0].confirmed; // Guarda si el pago está confirmado.
    // Valida que el estado del pedido y la existencia del pago sean coherentes.
    if (
      (order.estado === 'pendiente' && hasConfirmedPayment) || // Pendiente no debería tener pago ya confirmado.
      (order.estado !== 'pendiente' && !hasConfirmedPayment) // Los demás estados sí requieren pago.
    ) { // Cierra la condición y abre el bloque de inconsistencia.
      await client.query('ROLLBACK'); // Revierte la transacción inconsistente.
      // Devuelve el objeto de error de coherencia entre pedido y pago.
      return res.status(409).json({
        message: 'La transición requiere que el pedido y su pago estén consistentes', // Explica la causa del conflicto.
      }); // Cierra la respuesta de conflicto de pago.
    } // Cierra el bloque de inconsistencia de pago.

    // Timestamps según transición //
    const extras = []; // Acumula columnas de fecha adicionales a actualizar.
    if (estado === 'listo') extras.push('ready_at = NOW()'); // Marca cuándo el plato quedó listo.
    if (estado === 'entregado') extras.push('delivered_at = NOW()'); // Marca cuándo se entregó el pedido.

    // Actualiza el pedido; el literal siguiente arma la consulta con extras opcionales.
    const { rows } = await client.query(
      // El literal cambia estado y updated_at, y añade ready_at o delivered_at según corresponda.
      `UPDATE orders SET estado = $1, updated_at = NOW()${extras.length ? `, ${extras.join(', ')}` : ''}
       WHERE id = $2 RETURNING *`,
      [estado, req.params.id] // Pasa el estado destino y el id del pedido.
    ); // Cierra la actualización del estado del pedido.

    // Mesa: esperando cuando el plato está listo //
    if (estado === 'listo' && order.table_id) { // Si el plato quedó listo y hay mesa asociada.
      await client.query(`UPDATE dining_tables SET estado = 'esperando' WHERE id = $1`, [order.table_id]); // Pone la mesa en esperando atención.
    } // Cierra la actualización de mesa a esperando.
    // Mesa: libre si no quedan pedidos activos al entregar //
    if (estado === 'entregado' && order.table_id) { // Si se entrega y hay mesa asociada.
      // Busca si todavía quedan otros pedidos activos en esa mesa.
      const pending = await client.query(
        // El literal excluye el pedido entregado y cuenta los que siguen activos.
        `SELECT 1 FROM orders
         WHERE table_id = $1 AND id <> $2 AND estado NOT IN ('entregado', 'cancelado') LIMIT 1`,
        [order.table_id, order.id] // Excluye el pedido que se acaba de entregar.
      ); // Cierra la búsqueda de pedidos activos restantes.
      if (!pending.rowCount) { // Si no hay pedidos activos en la mesa.
        await client.query(`UPDATE dining_tables SET estado = 'libre' WHERE id = $1`, [order.table_id]); // Deja la mesa libre.
      } // Cierra la liberación de la mesa.
    } // Cierra el bloque de entrega con mesa.

    // Notificación persistente para el rol destino //
    // Guarda una notificación en base de datos con los datos del pedido.
    await client.query(
      // El literal inserta título, mensaje, tipo y rol destino de la notificación.
      `INSERT INTO notifications (titulo, mensaje, tipo, rol_destino)
       VALUES ($1, $2, $3, $4)`,
      [ // Inicia el arreglo de valores de la notificación.
        `Pedido ${order.codigo}`, // Título con el código del pedido.
        `Estado actualizado a ${estado}`, // Mensaje con el nuevo estado.
        'pedido', // Tipo de notificación.
        estado === 'listo' ? 'mozo' : null, // Dirige la notificación al mozo cuando el plato está listo.
      ] // Cierra el arreglo de valores de la notificación.
    ); // Cierra la inserción de la notificación persistente.

    await client.query('COMMIT'); // Confirma la transacción del cambio de estado.
    const detail = await getOrderDetail(rows[0].id, database); // Recupera el detalle actualizado del pedido.
    if (hasConfirmedPayment && rows[0].estado === 'en_cocina') { // Si pasó a cocina con pago confirmado.
      emitToStaffFn('orders:updated', detail); // Avisa a todo el personal, incluida cocina.
    } else { // Para el resto de transiciones.
      emitToStaffExceptRoleFn('cocina', 'orders:updated', detail); // Avisa al personal excepto a cocina.
    } // Cierra la decisión de notificación al personal.
    if (estado === 'listo') emitToRoleFn('mozo', 'orders:ready', detail); // Avisa al mozo cuando el plato está listo.
    if (rows[0].tracking_code_hash) { // Si el pedido tiene seguimiento público activo.
      try { // La notificación al cliente es secundaria.
        // Envía el nuevo estado al cliente que sigue el pedido.
        emitToOrderTrackingFn(
          rows[0].tracking_code_hash, // Huella del código de seguimiento del pedido.
          'storefront:order-status', // Nombre del evento enviado al storefront.
          { // Inicia el objeto con el estado enviado al cliente.
            estado: rows[0].estado, // Estado actualizado del pedido.
            updated_at: rows[0].updated_at, // Fecha de la última actualización.
          }, // Cierra el objeto del evento de seguimiento.
        ); // Cierra la llamada a emitToOrderTrackingFn.
      } catch (error) { // Captura fallos al notificar al cliente.
        console.error('Estado guardado, pero falló la actualización del cliente:', error); // Registra el fallo sin revertir el estado.
      } // Cierra el catch de la notificación al cliente.
    } // Cierra la validación de seguimiento público.
    res.json(detail); // Devuelve el detalle actualizado del pedido.
  } catch (err) { // Captura errores y revierte la transacción.
    await client.query('ROLLBACK'); // Deshace todos los cambios de la transacción.
    console.error(err); // Registra el error en los logs.
    res.status(500).json({ message: 'Error al actualizar estado' }); // Responde con error interno.
  } finally { // Se ejecuta siempre tras éxito o error.
    client.release(); // Devuelve el cliente al pool de conexiones.
  } // Cierra try, catch y finally del cambio de estado.
}); // Cierra la ruta PATCH de cambio de estado.

return router; // Devuelve el enrutador configurado.
} // Cierra la función createOrdersRouter.

const router = createOrdersRouter(); // Crea la instancia principal del enrutador con dependencias por defecto.
router.createOrdersRouter = createOrdersRouter; // Expone la fábrica para pruebas o inyección de dependencias.

module.exports = router; // Exporta el enrutador como módulo principal.
