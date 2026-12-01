const { createHash, randomBytes } = require('node:crypto') // importa hash SHA-256 y generación de bytes aleatorios
const pool = require('../db/pool') // importa el pool compartido de conexiones a la base de datos
// importa utilidades para generar, cifrar y hashear tokens opacos
const {
  createOpaqueToken, // crea tokens aleatorios opacos para seguimiento
  decryptValue, // descifra valores previamente cifrados
  encryptValue, // cifra valores sensibles antes de guardarlos
  hashOpaqueToken, // transforma un token en su hash para almacenarlo
} = require('../utils/storefrontTokens') // cierra la importación de utilidades de tokens
// define el patrón que deben cumplir los identificadores UUID
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i // valida un UUID hexadecimal de 36 caracteres
const TOKEN_PATTERN = /^[0-9a-f]{64}$/i // valida tokens opacos de 64 caracteres hexadecimales
// define el patrón de claves de idempotencia UUID versión 4
const IDEMPOTENCY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i // exige un UUID v4 canónico
const ALLOWED_PAYMENT_METHODS = new Set(['yape', 'efectivo', 'tarjeta']) // métodos de pago admitidos por la tienda
// define un error propio con código HTTP para la capa de storefront
class StorefrontError extends Error {
  // guarda el estado HTTP y el mensaje del error
  constructor(status, message) {
    super(message) // inicializa la clase Error con el mensaje recibido
    this.status = status // expone el código HTTP para responder al cliente
  } // cierra el constructor de StorefrontError
} // cierra la clase StorefrontError
// valida que un objeto solo contenga las claves permitidas
function onlyKeys(value, allowed, field) {
  // rechaza valores que no sean objetos planos
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new StorefrontError(400, `${field} no es válido`) // lanza error 400 por objeto inválido
  } // cierra la comprobación de tipo de objeto
  // detecta claves que no estén en la lista blanca
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new StorefrontError(400, `${field} contiene campos no permitidos`) // avisa de campos extraños
  } // cierra la comprobación de claves permitidas
} // cierra la función onlyKeys
// valida y devuelve un texto obligatorio recortado
function requiredText(value, field, minLength, maxLength) {
  // comprueba que el valor sea efectivamente una cadena
  if (typeof value !== 'string') {
    throw new StorefrontError(400, `${field} es obligatorio`) // exige que el campo esté presente
  } // cierra la validación de tipo
  const text = value.trim() // elimina espacios en blanco alrededor del texto
  // verifica que la longitud esté dentro de los límites
  if (text.length < minLength || text.length > maxLength) {
    throw new StorefrontError(400, `${field} no es válido`) // rechaza textos fuera de rango
  } // cierra la validación de longitud
  return text // devuelve el texto normalizado
} // cierra la función requiredText
// valida y devuelve un texto opcional, o null si falta
function optionalText(value, field, minLength, maxLength) {
  if (value == null) return null // trata null y undefined como ausencia del campo
  // comprueba que, si existe, sea una cadena
  if (typeof value !== 'string') {
    throw new StorefrontError(400, `${field} no es válido`) // rechaza tipos incorrectos
  } // cierra la validación de tipo
  const text = value.trim() // recorta espacios periféricos
  if (text.length === 0) return null // convierte una cadena vacía en null
  // comprueba los límites de longitud del texto opcional
  if (text.length < minLength || text.length > maxLength) {
    throw new StorefrontError(400, `${field} no es válido`) // rechaza longitudes inválidas
  } // cierra la validación de longitud
  return text // devuelve el texto opcional normalizado
} // cierra la función optionalText
// serializa un valor de forma determinista para comparar solicitudes
function stableStringify(value) {
  // los arreglos se serializan conservando su orden
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]` // convierte cada elemento y une con comas
  } // cierra el caso de arreglos
  // los objetos se serializan con sus claves ordenadas
  if (value && typeof value === 'object') {
    const entries = Object.keys(value) // obtiene las claves propias del objeto
      .sort() // las ordena alfabéticamente para estabilidad
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`) // serializa cada par clave/valor
    return `{${entries.join(',')}}` // construye la representación JSON ordenada
  } // cierra el caso de objetos
  return JSON.stringify(value) // serializa valores primitivos con JSON estándar
} // cierra la función stableStringify
// valida y normaliza el cuerpo de un pedido de storefront
function normalizeOrder(payload) {
  // comprueba que el pedido solo tenga los campos esperados
  onlyKeys(
    payload, // objeto original del pedido
    ['items', 'cliente', 'comprobante', 'paymentMethod', 'tableToken', 'notas'], // campos permitidos en el pedido
    'El pedido', // nombre usado en mensajes de error
  ) // cierra la validación de claves del pedido
  // exige entre 1 y 50 productos por pedido
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 50) {
    throw new StorefrontError(400, 'El pedido debe tener entre 1 y 50 productos') // limita el tamaño del pedido
  } // cierra la validación de cantidad de items
  const seenProducts = new Set() // lleva registro de productos ya vistos para evitar duplicados
  // normaliza cada producto del pedido
  const items = payload.items.map((item) => {
    onlyKeys(item, ['product_id', 'cantidad', 'notas'], 'Un producto') // valida las claves de cada item
    // comprueba que el identificador de producto sea un UUID válido
    if (typeof item.product_id !== 'string' || !UUID_PATTERN.test(item.product_id)) {
      throw new StorefrontError(400, 'El identificador de un producto no es válido') // rechaza IDs mal formados
    } // cierra la validación del ID de producto
    // evita que el mismo producto aparezca dos veces
    if (seenProducts.has(item.product_id.toLowerCase())) {
      throw new StorefrontError(400, 'No repitas productos en el pedido') // rechaza productos duplicados
    } // cierra la comprobación de duplicados
    seenProducts.add(item.product_id.toLowerCase()) // registra el producto en minúsculas
    const cantidad = Number(item.cantidad) // convierte la cantidad a número
    // valida que la cantidad sea un entero entre 1 y 99
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
      throw new StorefrontError(400, 'La cantidad de un producto no es válida') // limita la cantidad permitida
    } // cierra la validación de cantidad
    const notas = item.notas == null ? null : requiredText(item.notas, 'Las notas', 0, 300) // normaliza notas del item
    return { product_id: item.product_id, cantidad, notas } // devuelve el item normalizado
  }) // cierra el mapeo de productos
  // comprueba que el método de pago esté permitido
  if (!ALLOWED_PAYMENT_METHODS.has(payload.paymentMethod)) {
    throw new StorefrontError(400, 'El método de pago no es válido') // rechaza métodos no soportados
  } // cierra la validación de método de pago
  // comprueba que el comprobante sea boleta o factura
  if (!['boleta', 'factura'].includes(payload.comprobante)) {
    throw new StorefrontError(400, 'El comprobante no es válido') // rechaza otros comprobantes
  } // cierra la validación de comprobante
  // valida las claves del bloque de datos del cliente
  onlyKeys(
    payload.cliente, // datos personales y fiscales del cliente
    [
      'nombre', // nombre del cliente
      'email', // correo electrónico opcional
      'telefono', // teléfono opcional
      'tipoDocumento', // tipo de documento (DNI o RUC)
      'documento', // número de documento
      'razonSocial', // razón social obligatoria para facturas
      'direccionFiscal', // dirección fiscal opcional para facturas
    ], // cierra la lista de campos del cliente
    'Los datos del cliente', // etiqueta del error si sobran campos
  ) // cierra la validación de claves del cliente
  // construye el objeto de cliente con valores normalizados
  const cliente = {
    nombre: requiredText(payload.cliente.nombre, 'El nombre', 2, 120), // nombre obligatorio entre 2 y 120 caracteres
    email: optionalText(payload.cliente.email, 'El correo', 5, 160)?.toLowerCase() ?? null, // correo opcional en minúsculas
    telefono: optionalText(payload.cliente.telefono, 'El teléfono', 6, 40), // teléfono opcional normalizado
    tipoDocumento: // elige el tipo de documento según comprobante o valor recibido
      payload.cliente.tipoDocumento == null // comprueba si el cliente omitió el tipo de documento
        ? payload.comprobante === 'factura' // para facturas el documento por defecto es RUC
          ? 'RUC' // tipo de documento por defecto para factura
          : 'DNI' // tipo de documento por defecto para boleta
        : requiredText(payload.cliente.tipoDocumento, 'El tipo de documento', 3, 3).toUpperCase(), // usa el valor indicado en mayúsculas
    documento: optionalText(payload.cliente.documento, 'El documento', 8, 11), // documento opcional normalizado
    razonSocial: null, // se completará solo en el caso de factura
    direccionFiscal: null, // se completará solo en el caso de factura
  } // cierra el objeto cliente
  // valida el formato del correo cuando se proporcionó
  if (cliente.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email)) {
    throw new StorefrontError(400, 'El correo no es válido') // rechaza correos con formato incorrecto
  } // cierra la validación de correo
  // aplica reglas específicas para boleta
  if (payload.comprobante === 'boleta') {
    // exige DNI y, si se da documento, que tenga 8 dígitos
    if (
      cliente.tipoDocumento !== 'DNI' || // la boleta solo admite DNI
      (cliente.documento != null && !/^\d{8}$/.test(cliente.documento)) // el DNI, si existe, debe tener 8 dígitos
    ) { // cierra la condición de documento de boleta
      throw new StorefrontError(400, 'La boleta solo acepta un DNI de 8 dígitos si se proporciona') // explica el requisito de la boleta
    } // cierra la validación de boleta
  } else { // en caso contrario se trata de una factura
    // exige RUC de 11 dígitos para facturas
    if (cliente.tipoDocumento !== 'RUC' || !/^\d{11}$/.test(cliente.documento || '')) {
      throw new StorefrontError(400, 'La factura requiere un RUC de 11 dígitos') // explica el requisito de la factura
    } // cierra la validación de RUC
    cliente.razonSocial = requiredText( // exige razón social para facturas
      payload.cliente.razonSocial, // valor enviado por el cliente
      'La razón social', // etiqueta del error
      3, // longitud mínima
      160, // longitud máxima
    ) // cierra la validación de razón social
    cliente.direccionFiscal = optionalText( // acepta dirección fiscal opcional
      payload.cliente.direccionFiscal, // valor enviado por el cliente
      'La dirección fiscal', // etiqueta del error
      5, // longitud mínima
      240, // longitud máxima
    ) // cierra la validación de dirección fiscal
  } // cierra la rama de factura
  const notas = payload.notas == null ? null : requiredText(payload.notas, 'Las notas', 0, 500) // normaliza notas generales del pedido
  let tableToken = null // guardará el token de mesa normalizado si se envió
  // comprueba si el pedido viene de una mesa
  if (payload.tableToken != null) {
    // valida el formato del token QR de mesa
    if (typeof payload.tableToken !== 'string' || !TOKEN_PATTERN.test(payload.tableToken)) {
      throw new StorefrontError(400, 'El código QR de la mesa no es válido') // rechaza tokens mal formados
    } // cierra la validación del token de mesa
    tableToken = payload.tableToken.toLowerCase() // normaliza el token a minúsculas
  } // cierra la comprobación de token de mesa
  // devuelve el pedido normalizado listo para persistir
  return {
    items, // productos validados con precios calculados después
    cliente, // datos del cliente normalizados
    comprobante: payload.comprobante, // tipo de comprobante solicitado
    paymentMethod: payload.paymentMethod, // método de pago solicitado
    notas, // notas generales del pedido
    tableToken, // token de mesa en minúsculas o null
    tableTokenHash: tableToken ? hashOpaqueToken(tableToken) : null, // hash del token para la base de datos
  } // cierra el objeto de pedido normalizado
} // cierra la función normalizeOrder
// calcula una huella estable del pedido para detectar reenvíos con otra solicitud
function requestFingerprint(normalized) {
  return createHash('sha256') // crea un hash SHA-256
    .update(stableStringify(normalized), 'utf8') // alimenta el hash con el pedido serializado
    .digest('hex') // devuelve el resumen en hexadecimal
} // cierra la función requestFingerprint
// valida y hashea la clave de idempotencia recibida
function idempotencyHash(key) {
  // comprueba que la clave tenga formato UUID v4
  if (typeof key !== 'string' || !IDEMPOTENCY_PATTERN.test(key)) {
    throw new StorefrontError(400, 'Falta una clave de idempotencia válida') // exige una clave válida
  } // cierra la validación de la clave
  return createHash('sha256').update(key.toLowerCase(), 'utf8').digest('hex') // hashea la clave normalizada
} // cierra la función idempotencyHash
// consulta el detalle completo de un pedido usando un cliente de transacción
async function getOrderDetail(client, orderId) {
  const { rows } = await client.query( // ejecuta la consulta de cabecera del pedido
    // SELECT de identificador, código, estado, tipo, importes y fechas del pedido
    // trae el número de mesa mediante LEFT JOIN con dining_tables
    // filtra por el id del pedido pasado como parámetro $1
    `SELECT o.id, o.codigo, o.estado, o.tipo, o.subtotal, o.total,
             o.table_id, o.requested_payment_method, o.created_at, o.updated_at,
             t.numero AS mesa_numero
      FROM orders o
      LEFT JOIN dining_tables t ON t.id = o.table_id
      WHERE o.id = $1`,
    [orderId], // parámetro que sustituye a $1
  ) // cierra la consulta de la cabecera
  if (!rows[0]) return null // devuelve null si no existe el pedido
  // obtiene en paralelo los productos y los datos del cliente
  const [items, customer] = await Promise.all([
    client.query( // consulta los productos del pedido
      // SELECT de los items con su producto, nombre, cantidades, precios y notas
      // filtra por order_id = $1 y ordena los resultados por nombre
      `SELECT id, product_id, nombre, cantidad, precio_unitario, subtotal, notas
       FROM order_items WHERE order_id = $1 ORDER BY nombre`,
      [orderId], // parámetro de la consulta de items
    ), // cierra la consulta de items
    client.query( // consulta los datos del cliente del pedido
      // SELECT de datos personales y fiscales guardados para el pedido
      // filtra por el order_id recibido como parámetro $1
      `SELECT nombre, email, telefono, comprobante, tipo_documento, documento,
              razon_social, direccion_fiscal
       FROM storefront_order_customers WHERE order_id = $1`,
      [orderId], // parámetro de la consulta del cliente
    ), // cierra la consulta del cliente
  ]) // cierra Promise.all
  // arma el detalle combinando cabecera, items y cliente
  return {
    ...rows[0], // copia todas las columnas de la cabecera del pedido
    items: items.rows, // agrega la lista de productos
    cliente: customer.rows[0], // agrega los datos del cliente
  } // cierra el objeto de detalle
} // cierra la función getOrderDetail
// fábrica de servicios de pedidos de storefront con dependencias inyectables
function createStorefrontOrders({
  database = pool, // usa el pool global si no se inyecta otra conexión
  encryptionKey = process.env.STOREFRONT_IDEMPOTENCY_ENCRYPTION_KEY, // clave de cifrado configurada en el entorno
} = {}) { // permite llamar a la fábrica sin argumentos
  // consulta los productos y categorías visibles en la tienda
  async function loadProducts() {
    const [products, categories] = await Promise.all([ // ejecuta ambas consultas en paralelo
      database.query( // consulta los productos disponibles
        // SELECT de datos de producto y categoría, excluyendo categorías inactivas
        // solo incluye productos disponibles y ordena por categoría y nombre
        `SELECT p.id, p.nombre, p.descripcion, p.precio, p.imagen_url,
                p.destacado, c.nombre AS categoria
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.disponible = TRUE AND (p.category_id IS NULL OR c.activo = TRUE)
         ORDER BY c.orden NULLS LAST, p.nombre`,
      ), // cierra la consulta de productos
      database.query( // consulta las categorías activas
        // SELECT de nombre, descripción y orden de las categorías activas
        // las ordena por orden definido y luego por nombre
        `SELECT nombre, descripcion, orden
         FROM categories WHERE activo = TRUE ORDER BY orden, nombre`,
      ), // cierra la consulta de categorías
    ]) // cierra Promise.all
    return { products: products.rows, categories: categories.rows } // devuelve ambos listados
  } // cierra la función loadProducts
  // resuelve una mesa a partir del token QR recibido
  async function resolveTable(tableToken) {
    // valida que el token QR tenga el formato esperado
    if (typeof tableToken !== 'string' || !TOKEN_PATTERN.test(tableToken)) {
      throw new StorefrontError(404, 'Código QR de mesa no válido') // oculta el motivo por seguridad
    } // cierra la validación de formato
    const { rows } = await database.query( // busca la mesa por el hash del token
      // SELECT de número y zona de la mesa cuyo hash de QR coincida
      `SELECT numero, zona FROM dining_tables WHERE qr_token_hash = $1`,
      [hashOpaqueToken(tableToken)], // parámetro con el hash del token
    ) // cierra la consulta de mesa
    if (!rows[0]) throw new StorefrontError(404, 'Código QR de mesa no válido') // rechaza tokens inexistentes
    return rows[0] // devuelve los datos de la mesa encontrada
  } // cierra la función resolveTable
  // crea un pedido de forma idempotente dentro de una transacción
  async function createOrder(payload, idempotencyKey) {
    const normalized = normalizeOrder(payload) // valida y normaliza el pedido recibido
    const keyHash = idempotencyHash(idempotencyKey) // hashea la clave de idempotencia
    const fingerprint = requestFingerprint(normalized) // calcula la huella de la solicitud
    const client = await database.connect() // obtiene una conexión para la transacción
    let transactionOpen = false // controla si hace falta revertir la transacción
    // bloque principal con manejo de errores y liberación de conexión
    try {
      await client.query('BEGIN') // inicia la transacción
      transactionOpen = true // marca la transacción como abierta
      // reserva la clave de idempotencia antes de crear el pedido
      const reserved = await client.query(
        // INSERT de la reserva con hash de clave y huella de solicitud
        // si la clave ya existe no inserta nada (ON CONFLICT DO NOTHING)
        // devuelve la clave insertada para saber si hubo conflicto
        `INSERT INTO storefront_order_requests (idempotency_key_hash, request_hash)
         VALUES ($1, $2)
         ON CONFLICT (idempotency_key_hash) DO NOTHING
         RETURNING idempotency_key_hash`,
        [keyHash, fingerprint], // parámetros de clave y huella
      ) // cierra la consulta de reserva
      // si no se insertó, la clave ya había sido usada
      if (reserved.rowCount === 0) {
        const existing = await client.query( // recupera la reserva previa bloqueándola
          // SELECT del hash de solicitud, pedido asociado y código de seguimiento cifrado
          // bloquea la fila con FOR UPDATE para evitar lecturas simultáneas
          `SELECT request_hash, order_id, tracking_code_ciphertext,
                  tracking_code_iv, tracking_code_auth_tag
           FROM storefront_order_requests
           WHERE idempotency_key_hash = $1
           FOR UPDATE`,
          [keyHash], // parámetro de la clave de idempotencia
        ) // cierra la consulta de la reserva existente
        const previous = existing.rows[0] // toma la fila previa si existe
        // comprueba que la solicitud previa sea idéntica a la actual
        if (!previous || previous.request_hash !== fingerprint) {
          throw new StorefrontError(409, 'La clave de envío ya se usó con otro pedido') // impide reutilizar la clave con otro contenido
        } // cierra la comprobación de huella
        // comprueba que el envío anterior ya tenga un pedido y código cifrado
        if (!previous.order_id || !previous.tracking_code_ciphertext) {
          throw new StorefrontError(503, 'El envío previo todavía no está disponible') // indica que el primer envío sigue en curso
        } // cierra la comprobación de disponibilidad
        const trackingCode = decryptValue( // descifra el código de seguimiento guardado
          { // objeto con los componentes del valor cifrado
            ciphertext: previous.tracking_code_ciphertext, // texto cifrado almacenado
            iv: previous.tracking_code_iv, // vector de inicialización
            authTag: previous.tracking_code_auth_tag, // etiqueta de autenticación
          }, // cierra el objeto de datos cifrados
          encryptionKey, // clave usada para descifrar
        ) // cierra decryptValue
        const order = await getOrderDetail(client, previous.order_id) // recupera el pedido anterior completo
        if (!order) throw new StorefrontError(503, 'No se pudo recuperar el pedido previo') // falla si el pedido desapareció
        await client.query('COMMIT') // confirma la lectura consistente
        transactionOpen = false // marca la transacción como cerrada
        return { created: false, order, trackingCode } // devuelve el pedido previo sin crear uno nuevo
      } // cierra la rama de reenvío idempotente
      let table = null // guardará la mesa si el pedido viene de un QR
      // comprueba si el pedido está asociado a una mesa
      if (normalized.tableTokenHash) {
        const result = await client.query( // busca la mesa por hash y la bloquea en modo compartido
          // SELECT de id y número de mesa por hash del token QR
          // usa FOR SHARE para impedir cambios mientras se crea el pedido
          `SELECT id, numero FROM dining_tables
           WHERE qr_token_hash = $1
           FOR SHARE`,
          [normalized.tableTokenHash], // parámetro con el hash normalizado
        ) // cierra la consulta de mesa
        table = result.rows[0] // toma la mesa encontrada, si la hay
        if (!table) throw new StorefrontError(400, 'El código QR de la mesa ya no es válido') // rechaza tokens caducados
      } // cierra la resolución de mesa
      const productIds = normalized.items.map((item) => item.product_id) // extrae los IDs de los productos pedidos
      const productResult = await client.query( // consulta y bloquea los productos disponibles
        // SELECT de id, nombre, precio y disponibilidad de los productos pedidos
        // filtra por la lista de IDs y solo los que están disponibles
        // bloquea las filas con FOR SHARE para consistencia de precios
        `SELECT id, nombre, precio, disponible
         FROM products
         WHERE id = ANY($1::uuid[]) AND disponible = TRUE
         FOR SHARE`,
        [productIds], // parámetro con el arreglo de IDs
      ) // cierra la consulta de productos
      const productsById = new Map( // indexa los productos por ID en minúsculas
        productResult.rows.map((product) => [product.id.toLowerCase(), product]), // crea pares ID-producto
      ) // cierra la creación del mapa
      // comprueba que todos los productos pedidos sigan existiendo y disponibles
      if (productsById.size !== normalized.items.length) {
        throw new StorefrontError(400, 'Uno o más productos ya no están disponibles') // avisa de productos faltantes
      } // cierra la validación de disponibilidad
      let subtotalCents = 0 // acumula el subtotal en centavos
      // calcula los importes de cada línea del pedido
      const orderItems = normalized.items.map((item) => {
        const product = productsById.get(item.product_id.toLowerCase()) // busca el producto normalizado
        const priceCents = Math.round(Number(product.precio) * 100) // convierte el precio a centavos
        const lineCents = priceCents * item.cantidad // calcula el importe de la línea
        // evita desbordamientos numéricos en el importe de la línea
        if (!Number.isSafeInteger(lineCents)) {
          throw new StorefrontError(400, 'El importe del pedido no es válido') // rechaza importes no seguros
        } // cierra la validación del importe de línea
        subtotalCents += lineCents // suma la línea al subtotal general
        // construye la fila que se guardará en order_items
        return {
          product_id: product.id, // ID canonical del producto
          nombre: product.nombre, // nombre capturado al momento del pedido
          cantidad: item.cantidad, // unidades solicitadas
          precio_unitario: (priceCents / 100).toFixed(2), // precio unitario con dos decimales
          subtotal: (lineCents / 100).toFixed(2), // subtotal de la línea con dos decimales
          notas: item.notas, // notas particulares del producto
        } // cierra la fila del item
      }) // cierra el mapeo de items con importes
      // valida el subtotal final antes de persisting
      if (!Number.isSafeInteger(subtotalCents) || subtotalCents > 9999999999) {
        throw new StorefrontError(400, 'El importe del pedido no es válido') // evita importes excesivos o inseguros
      } // cierra la validación del subtotal
      const trackingCode = createOpaqueToken() // genera el código opaco para seguir el pedido
      const trackingCodeHash = hashOpaqueToken(trackingCode) // calcula el hash que se guardará en la BD
      const codigo = `W-${randomBytes(9).toString('hex').toUpperCase()}` // genera el código visible del pedido
      const total = (subtotalCents / 100).toFixed(2) // calcula el total con dos decimales
      const tipo = table ? 'mesa' : 'web' // distingue pedidos de mesa y web
      const orderResult = await client.query( // inserta la cabecera del pedido
        // INSERT de pedido con código, mesa, estado pendiente, tipo, notas e importes
        // guarda el método de pago solicitado y el hash del código de seguimiento
        // el mozo queda NULL y subtotal y total se toman del mismo parámetro
        // devuelve el id generado
        `INSERT INTO orders
           (codigo, table_id, mozo_id, estado, tipo, notas, subtotal, total,
            requested_payment_method, tracking_code_hash)
         VALUES ($1, $2, NULL, 'pendiente', $3, $4, $5, $5, $6, $7)
         RETURNING id`,
        [ // abre la lista de parámetros de la inserción
          codigo, // código visible del pedido
          table ? table.id : null, // id de mesa o null
          tipo, // tipo de pedido: mesa o web
          normalized.notas, // notas generales
          total, // importe usado como subtotal y total
          normalized.paymentMethod, // método de pago solicitado
          trackingCodeHash, // hash del código de seguimiento
        ], // cierra la lista de parámetros
      ) // cierra la inserción del pedido
      const orderId = orderResult.rows[0].id // captura el id del pedido recién creado
      const customer = normalized.cliente // toma los datos normalizados del cliente
      await client.query( // inserta los datos fiscales del cliente
        // INSERT en storefront_order_customers con los nueve campos del cliente
        // asocia el registro al pedido recién creado mediante order_id
        `INSERT INTO storefront_order_customers
           (order_id, nombre, email, telefono, comprobante, tipo_documento,
            documento, razon_social, direccion_fiscal)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [ // abre la lista de parámetros del cliente
          orderId, // id del pedido asociado
          customer.nombre, // nombre del cliente
          customer.email, // correo del cliente
          customer.telefono, // teléfono del cliente
          normalized.comprobante, // tipo de comprobante
          customer.tipoDocumento, // tipo de documento
          customer.documento, // número de documento
          customer.razonSocial, // razón social o null
          customer.direccionFiscal, // dirección fiscal o null
        ], // cierra la lista de parámetros del cliente
      ) // cierra la inserción del cliente
      // inserta cada producto del pedido
      for (const item of orderItems) {
        await client.query( // inserta una línea de producto
          // INSERT en order_items con los siete campos de la línea
          // vincula cada línea al pedido mediante order_id
          `INSERT INTO order_items
             (order_id, product_id, nombre, cantidad, precio_unitario, subtotal, notas)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [ // abre la lista de parámetros de la línea
            orderId, // id del pedido
            item.product_id, // id del producto
            item.nombre, // nombre del producto
            item.cantidad, // cantidad pedida
            item.precio_unitario, // precio unitario calculado
            item.subtotal, // subtotal de la línea
            item.notas, // notas del producto
          ], // cierra la lista de parámetros de la línea
        ) // cierra la inserción de la línea
      } // cierra el recorrido de items
      // marca la mesa como ocupada si el pedido viene de un QR
      if (table) {
        await client.query( // actualiza el estado de la mesa
          // UPDATE del estado de dining_tables a ocupada para la mesa del pedido
          `UPDATE dining_tables SET estado = 'ocupada' WHERE id = $1`,
          [table.id], // parámetro con el id de la mesa
        ) // cierra la actualización de la mesa
      } // cierra el bloque de mesa ocupada
      const encryptedCode = encryptValue(trackingCode, encryptionKey) // cifra el código de seguimiento antes de guardarlo
      await client.query( // actualiza la reserva con el pedido y el código cifrado
        // UPDATE de la reserva con id del pedido y los tres componentes del cifrado
        // identifica la fila por el hash de la clave de idempotencia
        `UPDATE storefront_order_requests
         SET order_id = $1, tracking_code_ciphertext = $2,
             tracking_code_iv = $3, tracking_code_auth_tag = $4
         WHERE idempotency_key_hash = $5`,
        [ // abre la lista de parámetros de la actualización
          orderId, // id del pedido creado
          encryptedCode.ciphertext, // texto cifrado
          encryptedCode.iv, // vector de inicialización
          encryptedCode.authTag, // etiqueta de autenticación
          keyHash, // hash de la clave de idempotencia
        ], // cierra la lista de parámetros
      ) // cierra la actualización de la reserva
      const order = await getOrderDetail(client, orderId) // recupera el detalle completo del pedido creado
      await client.query('COMMIT') // confirma todos los cambios de la transacción
      transactionOpen = false // marca la transacción como cerrada
      return { created: true, order, trackingCode } // devuelve el pedido creado y su código de seguimiento
    } catch (error) { // captura cualquier fallo durante la creación
      if (transactionOpen) await client.query('ROLLBACK') // revierte cambios si la transacción sigue abierta
      if (error.status) throw error // propaga errores propios con estado HTTP
      // detecta errores de esquema pendiente de migrar
      if (error.code === '42703' || error.code === '42P01') {
        throw new StorefrontError(503, 'La migración de pedidos web aún no está aplicada') // explica la causa de forma amigable
      } // cierra la detección de errores de esquema
      throw error // propaga cualquier otro error inesperado
    } finally { // se ejecuta siempre al terminar
      client.release() // devuelve la conexión al pool
    } // cierra el bloque finally de createOrder
  } // cierra la función createOrder
  
  // simula el resultado de un pago en línea para un pedido de storefront
  async function simulatePayment(trackingCode, outcome) {
    // valida el formato del código de seguimiento
    if (typeof trackingCode !== 'string' || !TOKEN_PATTERN.test(trackingCode)) {
      throw new StorefrontError(404, 'Pedido no encontrado') // oculta pedidos inexistentes
    } // cierra la validación del código de seguimiento
    // admite solo resultados aprobado o rechazado
    if (!['aprobado', 'rechazado'].includes(outcome)) {
      throw new StorefrontError(400, 'Resultado de simulación no válido') // rechaza resultados desconocidos
    } // cierra la validación del resultado
    const client = await database.connect() // obtiene una conexión para la transacción
    let transactionOpen = false // controla si hay que revertir los cambios
    // bloque principal con control transaccional
    try {
      await client.query('BEGIN') // inicia la transacción
      transactionOpen = true // marca la transacción como abierta
      const trackingHash = hashOpaqueToken(trackingCode) // calcula el hash del código de seguimiento
      const { rows } = await client.query( // consulta el pedido por su código de seguimiento
        // SELECT de datos del pedido y del cliente unidos por order_id
        // filtra por el hash del código de seguimiento
        // bloquea solo la fila de orders con FOR UPDATE
        `SELECT o.id, o.codigo, o.estado, o.total,
                o.requested_payment_method,
                c.comprobante, c.nombre, c.documento
         FROM orders o
         JOIN storefront_order_customers c ON c.order_id = o.id
         WHERE o.tracking_code_hash = $1
         FOR UPDATE OF o`,
        [trackingHash], // parámetro con el hash del código
      ) // cierra la consulta del pedido
      const order = rows[0] // toma el pedido encontrado
      // comprueba que el pedido exista
      if (!order) {
        throw new StorefrontError(404, 'Pedido no encontrado') // rechaza códigos inexistentes
      } // cierra la comprobación de existencia
      // solo se pueden simular pagos de yape o tarjeta
      if (!['yape', 'tarjeta'].includes(order.requested_payment_method)) {
        throw new StorefrontError(400, 'Este pedido no admite pago simulado en línea') // excluye efectivo
      } // cierra la validación del método de pago
      const existingPayment = await client.query( // consulta si el pedido ya tiene un pago
        'SELECT * FROM payments WHERE order_id = $1 LIMIT 1', // busca un único pago asociado
        [order.id], // parámetro con el id del pedido
      ) // cierra la consulta de pagos existentes
      // gestiona el caso de un pedido ya pagado
      if (order.estado === 'pagado') {
        const payment = existingPayment.rows[0] // toma el pago registrado
        // comprueba que el pago sea una simulación equivalente a la actual
        if (
          payment?.cajero_id == null && // la simulación no debe tener cajero asignado
          payment?.referencia?.startsWith('SIMULADO-') && // la referencia debe marcar la simulación
          payment.metodo === order.requested_payment_method && // el método debe coincidir
          Number(payment.monto) === Number(order.total) // el monto debe coincidir con el total
        ) { // cierra la condición de pago simulado equivalente
          const detail = await getOrderDetail(client, order.id) // recupera el detalle del pedido
          await client.query('COMMIT') // confirma la transacción de solo lectura
          transactionOpen = false // marca la transacción como cerrada
          // devuelve el resultado de la simulación ya aplicada
          return {
            resultado: 'aprobado', // indica que el pago ya estaba aprobado
            order: { ...detail, payment }, // incluye el detalle y el pago existente
            replayed: true, // señala que se trata de un reenvío
          } // cierra el objeto devuelto
        } // cierra la rama de pago simulado previo
        throw new StorefrontError(409, 'El pedido ya fue pagado o no admite pago') // rechaza pagos incompatibles
      } // cierra la rama de pedido pagado
      // comprueba que el pedido siga pendiente de pago
      if (order.estado !== 'pendiente') {
        throw new StorefrontError(409, 'El pedido ya fue pagado o no admite pago') // rechaza estados finales distintos
      } // cierra la validación de estado pendiente
      // impide pagar dos veces el mismo pedido
      if (existingPayment.rowCount > 0) {
        throw new StorefrontError(409, 'El pedido ya tiene un pago registrado') // evita pagos duplicados
      } // cierra la comprobación de duplicados
      // devuelve el resultado rechazado sin insertar pagos
      if (outcome === 'rechazado') {
        const detail = await getOrderDetail(client, order.id) // recupera el detalle para responder
        await client.query('COMMIT') // confirma la transacción sin cambios de pago
        transactionOpen = false // marca la transacción como cerrada
        return { resultado: 'rechazado', order: detail } // informa del rechazo del pago simulado
      } // cierra la rama de pago rechazado
      const metodo = order.requested_payment_method // usa el método de pago solicitado
      const documento = order.comprobante // usa el comprobante del pedido
      const serie = documento === 'factura' ? 'F001' : 'B001' // elige la serie según comprobante
      const numero = String(Date.now()).slice(-8) // genera un número de comprobante basado en la fecha
      const referencia = `SIMULADO-${randomBytes(6).toString('hex').toUpperCase()}` // genera una referencia única de simulación
      const { rows: paymentRows } = await client.query( // inserta el pago simulado
        // INSERT en payments con método, documento, serie, número y monto
        // guarda la referencia simulada y los datos del cliente, sin cajero
        // devuelve la fila insertada
        `INSERT INTO payments
          (order_id, metodo, documento, serie, numero, monto,
           referencia, cliente_nombre, cliente_documento, cajero_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)
         RETURNING *`,
        [ // abre la lista de parámetros del pago
          order.id, // id del pedido pagado
          metodo, // método de pago
          documento, // tipo de comprobante
          serie, // serie del comprobante
          numero, // número del comprobante
          order.total, // monto del pago
          referencia, // referencia de simulación
          order.nombre, // nombre del cliente
          order.documento, // documento del cliente
        ], // cierra la lista de parámetros del pago
      ) // cierra la inserción del pago
      const { rows: updatedOrders } = await client.query( // confirma el pedido como pagado
        // UPDATE de orders a estado pagado con fecha de pago y actualización
        // solo aplica si el pedido sigue pendiente y devuelve la fila cambiada
        `UPDATE orders
         SET estado = 'pagado', paid_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND estado = 'pendiente'
         RETURNING *`,
        [order.id], // parámetro con el id del pedido
      ) // cierra la actualización del pedido
      // verifica que la actualización haya afectado al pedido
      if (!updatedOrders[0]) {
        throw new StorefrontError(409, 'No se pudo confirmar el pedido') // falla si el estado cambió durante la transacción
      } // cierra la verificación de confirmación
      await client.query( // crea la notificación para cocina
        // INSERT en notifications con título, mensaje del pedido, tipo y rol destino
        // el mensaje incluye el código del pedido pagado
        `INSERT INTO notifications (titulo, mensaje, tipo, rol_destino)
         VALUES ('Nuevo pedido pagado', $1, 'pedido', 'cocina')`,
        [`Pedido ${order.codigo} listo para cocina`], // parámetro con el mensaje personalizado
      ) // cierra la inserción de la notificación
      const detail = await getOrderDetail(client, order.id) // obtiene el detalle final del pedido pagado
      // arma la respuesta con el detalle y el pago insertado
      const resultOrder = {
        ...detail, // copia el detalle del pedido
        payment: paymentRows[0], // agrega el pago recién creado
      } // cierra el objeto de respuesta
      await client.query('COMMIT') // confirma pago, cambio de estado y notificación
      transactionOpen = false // marca la transacción como cerrada
      return { resultado: 'aprobado', order: resultOrder, replayed: false } // devuelve el pago aprobado recién creado
    } catch (error) { // captura fallos durante la simulación
      if (transactionOpen) await client.query('ROLLBACK') // revierte cambios si la transacción sigue abierta
      if (error.status) throw error // propaga errores propios con estado HTTP
      // traduce violaciones de unicidad en conflicto de pago duplicado
      if (error.code === '23505') {
        throw new StorefrontError(409, 'El pedido ya tiene un pago registrado') // informa de pago duplicado
      } // cierra el manejo de unicidad
      throw error // propaga cualquier otro error inesperado
    } finally { // se ejecuta siempre al terminar
      client.release() // devuelve la conexión al pool
    } // cierra el bloque finally de simulatePayment
  } // cierra la función simulatePayment
  // consulta el estado de un pedido a partir de su código de seguimiento
  async function findTrackedOrder(trackingCode) {
    // valida el formato del código de seguimiento
    if (typeof trackingCode !== 'string' || !TOKEN_PATTERN.test(trackingCode)) {
      throw new StorefrontError(404, 'Pedido no encontrado') // oculta códigos mal formados
    } // cierra la validación del código
    const { rows } = await database.query( // consulta la cabecera y la reseña del pedido
      // SELECT de código, estado, importes y fechas del pedido
      // trae el número de mesa y la reseña como objeto JSON si existe
      // une reviews por order_id y filtra por hash de seguimiento
      `SELECT o.codigo, o.estado, o.total, o.created_at, o.updated_at,
              t.numero AS mesa_numero,
              CASE WHEN r.id IS NULL THEN NULL
                   ELSE json_build_object(
                     'id', r.id,
                     'calificacion', r.calificacion,
                     'comentario', r.comentario,
                     'created_at', r.created_at
                   )
              END AS review
       FROM orders o
       LEFT JOIN dining_tables t ON t.id = o.table_id
       LEFT JOIN reviews r ON r.order_id = o.id
       WHERE o.tracking_code_hash = $1`,
      [hashOpaqueToken(trackingCode)], // parámetro con el hash del código
    ) // cierra la consulta de cabecera seguida
    const order = rows[0] // toma el pedido encontrado
    if (!order) throw new StorefrontError(404, 'Pedido no encontrado') // rechaza códigos inexistentes
    const { rows: items } = await database.query( // consulta los productos del pedido seguido
      // SELECT de nombre, cantidad, precio y subtotal de cada producto
      // filtra por el id del pedido obtenido del hash de seguimiento
      // ordena los productos por nombre
      `SELECT nombre, cantidad, precio_unitario, subtotal
       FROM order_items
       WHERE order_id = (SELECT id FROM orders WHERE tracking_code_hash = $1)
       ORDER BY nombre`,
      [hashOpaqueToken(trackingCode)], // parámetro con el hash del código
    ) // cierra la consulta de productos seguidos
    return { ...order, items } // devuelve la cabecera enriquecida con sus productos
  } // cierra la función findTrackedOrder
  // registra la calificación de un pedido entregado usando su código de seguimiento
  async function submitTrackedReview(trackingCode, payload) {
    // valida el formato del código de seguimiento
    if (typeof trackingCode !== 'string' || !TOKEN_PATTERN.test(trackingCode)) {
      throw new StorefrontError(404, 'Pedido no encontrado') // oculta códigos mal formados
    } // cierra la validación del código
    onlyKeys(payload, ['calificacion', 'comentario'], 'La calificación') // admite solo calificación y comentario
    // valida que la calificación sea un entero de 1 a 5
    if (
      !Number.isInteger(payload.calificacion) || // exige un número entero
      payload.calificacion < 1 || // exige al menos una estrella
      payload.calificacion > 5 // exige como máximo cinco estrellas
    ) { // cierra la condición de calificación inválida
      throw new StorefrontError(400, 'La calificación debe ser de 1 a 5 estrellas') // explica el rango permitido
    } // cierra la validación de calificación
    const comentario = optionalText( // normaliza el comentario opcional
      payload.comentario, // texto enviado por el cliente
      'El comentario', // etiqueta del error
      1, // longitud mínima
      1000, // longitud máxima
    ) // cierra la normalización del comentario
    const client = await database.connect() // obtiene una conexión para la transacción
    let transactionOpen = false // controla si hay que revertir los cambios
    // bloque principal con control transaccional
    try {
      await client.query('BEGIN') // inicia la transacción
      transactionOpen = true // marca la transacción como abierta
      const { rows: orders } = await client.query( // consulta y bloquea el pedido a calificar
        // SELECT de id, estado y nombre del cliente del pedido
        // une la tabla de clientes por order_id
        // filtra por hash de seguimiento y bloquea la fila de orders
        `SELECT o.id, o.estado, c.nombre
         FROM orders o
         JOIN storefront_order_customers c ON c.order_id = o.id
         WHERE o.tracking_code_hash = $1
         FOR UPDATE OF o`,
        [hashOpaqueToken(trackingCode)], // parámetro con el hash del código
      ) // cierra la consulta del pedido a calificar
      const order = orders[0] // toma el pedido encontrado
      if (!order) throw new StorefrontError(404, 'Pedido no encontrado') // rechaza códigos inexistentes
      // solo se pueden calificar pedidos ya entregados
      if (order.estado !== 'entregado') {
        throw new StorefrontError( // lanza error de conflicto con mensaje explicativo
          409, // código HTTP de conflicto
          'Solo puedes calificar un pedido después de que sea entregado', // motivo del rechazo
        ) // cierra la creación del error
      } // cierra la validación de estado entregado
      const { rows: insertedReviews } = await client.query( // inserta la reseña del pedido
        // INSERT de reseña con nombre del cliente, calificación, comentario y pedido
        // no inserta nada si ya existe reseña para ese pedido
        // devuelve id, calificación, comentario y fecha de creación
        `INSERT INTO reviews (cliente_nombre, calificacion, comentario, order_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (order_id) WHERE order_id IS NOT NULL DO NOTHING
         RETURNING id, calificacion, comentario, created_at`,
        [order.nombre, payload.calificacion, comentario, order.id], // parámetros de la reseña
      ) // cierra la inserción de la reseña
      let review = insertedReviews[0] // toma la reseña insertada, si la hay
      const created = Boolean(review) // indica si la reseña fue creada en esta llamada
      // si ya existía, recupera la reseña previa
      if (!review) {
        const { rows: existingReviews } = await client.query( // consulta la reseña ya guardada
          // SELECT de id, calificación, comentario y fecha de la reseña existente
          // filtra por el id del pedido
          `SELECT id, calificacion, comentario, created_at
           FROM reviews
           WHERE order_id = $1`,
          [order.id], // parámetro con el id del pedido
        ) // cierra la consulta de reseña existente
        review = existingReviews[0] // usa la reseña recuperada
        // garantiza que la reseña existente realmente se haya encontrado
        if (!review) {
          throw new Error('No se pudo guardar ni recuperar la calificación') // falla si no hay reseña alguna
        } // cierra la comprobación de reseña recuperada
      } // cierra la rama de reseña existente
      await client.query('COMMIT') // confirma la inserción o recuperación de la reseña
      transactionOpen = false // marca la transacción como cerrada
      return { review, created } // devuelve la reseña y si se creó ahora
    } catch (error) { // captura fallos durante el registro de la reseña
      if (transactionOpen) await client.query('ROLLBACK') // revierte cambios si la transacción sigue abierta
      throw error // propaga el error al llamador
    } finally { // se ejecuta siempre al terminar
      client.release() // devuelve la conexión al pool
    } // cierra el bloque finally de submitTrackedReview
  } // cierra la función submitTrackedReview
  // devuelve la API pública del servicio de pedidos
  return {
    createOrder, // crea pedidos de forma idempotente
    findTrackedOrder, // consulta un pedido por código de seguimiento
    loadProducts, // lista productos y categorías disponibles
    resolveTable, // resuelve una mesa a partir de un token QR
    simulatePayment, // simula el pago de un pedido
    submitTrackedReview, // registra la calificación de un pedido entregado
  } // cierra el objeto devuelto por la fábrica
} // cierra la función createStorefrontOrders
// exporta los elementos públicos del módulo
module.exports = {
  StorefrontError, // clase de error con estado HTTP
  createStorefrontOrders, // fábrica de servicios de pedidos
  hashOpaqueToken, // utilidad para hashear tokens
  idempotencyHash, // utilidad para validar y hashear claves de idempotencia
  normalizeOrder, // validador y normalizador de pedidos
  requestFingerprint, // calculador de huellas de solicitud
} // cierra el objeto de exportaciones
