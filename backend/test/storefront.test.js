const assert = require('node:assert/strict') // Carga el módulo de aserciones estrictas de Node.
const fs = require('node:fs') // Carga el sistema de archivos para leer las migraciones.
const path = require('node:path') // Carga utilidades para construir rutas de archivos.
const test = require('node:test') // Carga el corredor de pruebas nativo de Node.
// Importa funciones para hashear, normalizar y obtener la huella de pedidos.
const {
  idempotencyHash, // Calcula el hash usado como clave de idempotencia.
  normalizeOrder, // Normaliza y valida los datos de un pedido.
  requestFingerprint, // Calcula la huella estable de un pedido normalizado.
} = require('../src/services/storefrontOrders') // Cierra la importación desde el servicio de pedidos.
// Importa utilidades para generar, cifrar, descifrar y hashear tokens opacos.
const {
  createOpaqueToken, // Genera un token aleatorio e impredecible.
  decryptValue, // Descifra un valor previamente cifrado.
  encryptValue, // Cifra un valor con una clave secreta.
  hashOpaqueToken, // Obtiene el hash irreversible de un token opaco.
} = require('../src/utils/storefrontTokens') // Cierra la importación desde el módulo de tokens.

// Define un pedido válido que sirve como base para varias pruebas.
const VALID_ORDER = {
  // Inicia la lista de productos solicitados.
  items: [
    // Inicia un producto del pedido.
    {
      product_id: 'a8f3f145-6e86-4f85-9485-208cf0cecc36', // Identificador único del producto pedido.
      cantidad: 2, // Cantidad de unidades de ese producto.
    }, // Cierra el producto y lo separa de posibles elementos siguientes.
  ], // Cierra la lista de productos del pedido.
  // Inicia los datos del cliente del pedido.
  cliente: {
    nombre: 'Ana Pérez', // Nombre del cliente.
    email: 'ana@example.com', // Correo electrónico del cliente.
    telefono: '999123456', // Teléfono del cliente.
    tipoDocumento: 'DNI', // Tipo de documento de identidad.
    documento: '12345678', // Número de documento de identidad.
  }, // Cierra los datos del cliente.
  comprobante: 'boleta', // Tipo de comprobante de pago solicitado.
  paymentMethod: 'yape', // Método de pago elegido.
} // Cierra el pedido de referencia.

// Prueba que la normalización acepte yape y rechace métodos de pago no permitidos.
test('normaliza un pedido y limita los métodos de pago aceptados', () => {
  const order = normalizeOrder(VALID_ORDER) // Normaliza el pedido de referencia.
  assert.equal(order.items[0].cantidad, 2) // Comprueba que la cantidad se conserve en el resultado.
  assert.equal(order.paymentMethod, 'yape') // Comprueba que yape se mantenga como método de pago.
  assert.equal(order.tableTokenHash, null) // Comprueba que no haya token de mesa sin proporcionarlo.
  // Verifica que un método de pago no soportado lance un error.
  assert.throws(
    () => normalizeOrder({ ...VALID_ORDER, paymentMethod: 'transferencia' }), // Intenta normalizar con transferencia, método rechazado.
    /método de pago/, // Exige que el mensaje de error mencione el método de pago.
  ) // Cierra la comprobación del error.
}) // Cierra la prueba de normalización y métodos de pago.

// Prueba que una boleta solo exija el nombre y deje vacíos los datos opcionales.
test('boleta solo requiere el nombre y mantiene vacíos los datos opcionales', () => {
  // Normaliza un pedido cuyo cliente únicamente tiene nombre.
  const order = normalizeOrder({
    ...VALID_ORDER, // Copia el resto de campos del pedido válido.
    cliente: { nombre: 'Ana Pérez' }, // Sustituye el cliente por uno sin datos opcionales.
  }) // Cierra la llamada a normalizeOrder.

  assert.equal(order.cliente.nombre, 'Ana Pérez') // Comprueba que el nombre se haya conservado.
  assert.equal(order.cliente.email, null) // Comprueba que el correo opcional quede como nulo.
  assert.equal(order.cliente.telefono, null) // Comprueba que el teléfono opcional quede como nulo.
  assert.equal(order.cliente.documento, null) // Comprueba que el documento opcional quede como nulo.
  assert.equal(order.cliente.tipoDocumento, 'DNI') // Comprueba que se asigne DNI por defecto.
}) // Cierra la prueba de cliente mínimo para boleta.

// Prueba que se rechacen datos de tarjeta y campos no reconocidos.
test('rechaza datos de tarjeta o campos no reconocidos sin persistirlos', () => {
  // Verifica que un número de tarjeta en el pedido provoque un error.
  assert.throws(
    () => normalizeOrder({ ...VALID_ORDER, cardNumber: '4111111111111111' }), // Intenta normalizar con un número de tarjeta prohibido.
    /campos no permitidos/, // Exige que el error indique que hay campos no permitidos.
  ) // Cierra la comprobación del error.
  // Verifica que un CVV dentro del cliente también provoque un error.
  assert.throws(
    // Define la función que se espera que lance el error.
    () =>
      // Normaliza el pedido con el campo CVV no permitido.
      normalizeOrder({
        ...VALID_ORDER, // Copia los campos base del pedido válido.
        cliente: { ...VALID_ORDER.cliente, cvv: '123' }, // Añade un CVV no permitido al cliente.
      }), // Cierra el objeto del pedido y la llamada a normalizeOrder.
    /campos no permitidos/, // Exige que el error indique que hay campos no permitidos.
  ) // Cierra la segunda comprobación del error.
}) // Cierra la prueba de rechazo de campos prohibidos.

// Prueba los requisitos específicos de una factura sin exigir datos fiscales opcionales.
test('factura requiere nombre, RUC y razón social, sin exigir contacto ni dirección fiscal', () => {
  // Normaliza un pedido con comprobante de factura y cliente con RUC.
  const invoice = normalizeOrder({
    ...VALID_ORDER, // Copia los campos base del pedido válido.
    comprobante: 'factura', // Cambia el comprobante a factura.
    // Inicia los datos del cliente de la factura.
    cliente: {
      nombre: 'Ana Pérez', // Nombre de la persona contacto.
      tipoDocumento: 'RUC', // Tipo de documento exigido para factura.
      documento: '20123456789', // Número de RUC de la empresa.
      razonSocial: 'Empresa Ejemplo SAC', // Razón social de la empresa facturada.
    }, // Cierra los datos del cliente de la factura.
  }) // Cierra la llamada a normalizeOrder.
  assert.equal(invoice.cliente.tipoDocumento, 'RUC') // Comprueba que el tipo de documento sea RUC.
  assert.equal(invoice.cliente.email, null) // Comprueba que el correo no sea obligatorio.
  assert.equal(invoice.cliente.telefono, null) // Comprueba que el teléfono no sea obligatorio.
  assert.equal(invoice.cliente.direccionFiscal, null) // Comprueba que la dirección fiscal quede vacía.
  assert.equal(invoice.cliente.razonSocial, 'Empresa Ejemplo SAC') // Comprueba que la razón social se conserve.
}) // Cierra la prueba de normalización de facturas.

// Prueba que la migración agregue columnas sin borrar pedidos ni clientes.
test('la migración permite guardar comprobantes sin borrar pedidos ni clientes', () => {
  // Lee el contenido de la migración que añade campos de cliente y comprobante.
  const migration = fs.readFileSync(
    path.join(__dirname, '../src/db/migrations/20261128_storefront_customer_receipt_fields.sql'), // Construye la ruta hacia el archivo SQL de la migración.
    'utf8', // Indica que el archivo debe leerse como texto UTF-8.
  ) // Cierra la lectura del archivo de migración.

  assert.match(migration, /ALTER COLUMN email DROP NOT NULL/) // Comprueba que email deje de ser obligatorio.
  assert.match(migration, /ALTER COLUMN telefono DROP NOT NULL/) // Comprueba que telefono deje de ser obligatorio.
  assert.match(migration, /ALTER COLUMN documento DROP NOT NULL/) // Comprueba que documento deje de ser obligatorio.
  assert.match(migration, /ADD CONSTRAINT storefront_order_customers_document_check/) // Comprueba que se añada la restricción de documento.
  assert.doesNotMatch(migration, /\b(DROP TABLE|DELETE\s+FROM|TRUNCATE)\b/i) // Comprueba que no haya sentencias destructivas.
}) // Cierra la prueba de la migración de comprobantes.

// Prueba que la migración de reseñas agregue la relación con pedidos sin borrar datos.
test('la migración de reseñas vincula calificaciones a pedidos sin borrar datos', () => {
  // Lee el contenido de la migración que vincula reseñas con pedidos.
  const migration = fs.readFileSync(
    path.join(__dirname, '../src/db/migrations/20261129_storefront_order_reviews.sql'), // Construye la ruta hacia el archivo SQL de reseñas.
    'utf8', // Indica que el archivo debe leerse como texto UTF-8.
  ) // Cierra la lectura del archivo de migración.

  assert.match(migration, /ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders\(id\)/) // Comprueba que se añada la columna order_id como clave foránea.
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS reviews_order_id_unique/) // Comprueba que se cree un índice único por pedido.
  assert.doesNotMatch(migration, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i) // Comprueba que no haya operaciones destructivas.
}) // Cierra la prueba de la migración de reseñas.

// Prueba que una mesa se identifique por el hash del token del QR y no por su número.
test('una mesa se representa por el hash del token del QR, no por el número enviado', () => {
  const token = 'c'.repeat(64) // Crea un token simulado de 64 caracteres hexadecimales.
  const order = normalizeOrder({ ...VALID_ORDER, tableToken: token }) // Normaliza el pedido incluyendo el token de mesa.
  assert.equal(order.tableToken, token) // Comprueba que el token original se conserve en el pedido.
  assert.equal(order.tableTokenHash, hashOpaqueToken(token)) // Comprueba que se guarde el hash del token.
  assert.equal('table_id' in order, false) // Comprueba que no se exponga un identificador numérico de mesa.
  // Verifica que un código de mesa simple no sea aceptado como token QR.
  assert.throws(
    () => normalizeOrder({ ...VALID_ORDER, tableToken: '7' }), // Intenta normalizar con el número de mesa '7'.
    /código QR/, // Exige que el error mencione el código QR.
  ) // Cierra la comprobación del error.
}) // Cierra la prueba de identificación de mesa por token QR.

// Prueba la generación de tokens opacos, su hash y el cifrado de la respuesta idempotente.
test('genera tokens no predecibles, los hashea y cifra la respuesta idempotente', () => {
  const token = createOpaqueToken() // Genera un token opaco aleatorio.
  const key = Buffer.alloc(32, 7).toString('base64') // Crea una clave de cifrado de 32 bytes en base64.
  const encrypted = encryptValue(token, key) // Cifra el token usando la clave creada.

  assert.match(token, /^[a-f0-9]{64}$/) // Comprueba que el token tenga 64 caracteres hexadecimales.
  assert.notEqual(hashOpaqueToken(token), token) // Comprueba que el hash no sea igual al token original.
  assert.equal(decryptValue(encrypted, key), token) // Comprueba que el token cifrado se pueda recuperar.
  // Verifica que el hash de idempotencia no deje la clave en texto plano.
  assert.notEqual(
    idempotencyHash('a0b1c2d3-e4f5-4a67-8b90-1234567890ab'), // Calcula el hash de la clave de idempotencia.
    'a0b1c2d3-e4f5-4a67-8b90-1234567890ab', // Clave original que no debe coincidir con el hash.
  ) // Cierra la comparación de hash e idempotencia.
}) // Cierra la prueba de tokens y cifrado.

// Prueba que la huella idempotente sea independiente del orden de las propiedades.
test('la huella idempotente no depende del orden de las propiedades', () => {
  const first = normalizeOrder(VALID_ORDER) // Normaliza el pedido usando el orden original de propiedades.
  // Normaliza el mismo pedido con las propiedades en otro orden.
  const second = normalizeOrder({
    paymentMethod: 'yape', // Establece primero el método de pago.
    comprobante: 'boleta', // Establece después el comprobante.
    cliente: VALID_ORDER.cliente, // Reutiliza el cliente del pedido base.
    items: VALID_ORDER.items, // Reutiliza los ítems del pedido base.
  }) // Cierra la llamada a normalizeOrder.
  assert.equal(requestFingerprint(first), requestFingerprint(second)) // Comprueba que ambas huellas sean iguales.
}) // Cierra la prueba de estabilidad de la huella.

// Prueba que la migración inicial sea aditiva y que el corredor exija confirmación.
test('la migración es aditiva y no contiene operaciones destructivas', () => {
  // Lee el contenido de la migración que crea las tablas del storefront.
  const migration = fs.readFileSync(
    path.join(__dirname, '../src/db/migrations/20261126_storefront_orders.sql'), // Construye la ruta hacia el archivo SQL inicial.
    'utf8', // Indica que el archivo debe leerse como texto UTF-8.
  ) // Cierra la lectura del archivo de migración.
  assert.doesNotMatch(migration, /\b(DROP|TRUNCATE|DELETE\s+FROM|CREATE\s+DATABASE)\b/i) // Comprueba que no haya sentencias destructivas.
  assert.match(migration, /ADD COLUMN IF NOT EXISTS/i) // Comprueba que las columnas se agreguen de forma segura.
  assert.match(migration, /CREATE TABLE IF NOT EXISTS/i) // Comprueba que las tablas se creen solo si no existen.

  const runner = fs.readFileSync(path.join(__dirname, '../src/db/migrate.js'), 'utf8') // Lee el script que ejecuta las migraciones.
  assert.match(runner, /--apply/) // Comprueba que el corredor requiera la bandera --apply.
  assert.match(runner, /--confirm-database=/) // Comprueba que exija confirmar la base de datos.
  assert.match(runner, /SELECT current_database\(\)/) // Comprueba que consulte el nombre de la base activa.
}) // Cierra la prueba de seguridad de la migración inicial.
