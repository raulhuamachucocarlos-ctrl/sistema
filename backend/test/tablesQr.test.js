const assert = require('node:assert/strict') // Carga el módulo de aserciones estrictas de Node.
const { createHash } = require('node:crypto') // Importa createHash para calcular el hash SHA-256 esperado.
const express = require('express') // Carga Express para montar el router de mesas.
const http = require('node:http') // Carga el módulo HTTP para levantar un servidor de prueba.
const jwt = require('jsonwebtoken') // Carga jsonwebtoken para firmar tokens de autenticación.
const test = require('node:test') // Carga el corredor de pruebas nativo de Node.
const tablesRouter = require('../src/routes/tables') // Carga el router de rutas de mesas.
const { decryptValue } = require('../src/utils/storefrontTokens') // Importa la función para descifrar el token del QR.

const JWT_SECRET = 'tables-qr-test-secret' // Secreto usado para firmar los tokens JWT de prueba.
const TABLE_ID = '8a69e8ad-ec99-4f13-8a20-8034eef01c96' // Identificador fijo de mesa usado en las pruebas.
const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64') // Clave de cifrado de 32 bytes en base64.

// Define una base de datos en memoria que simula las consultas sobre mesas.
class MemoryDatabase {
  // Inicializa el estado de la base simulada.
  constructor() {
    this.table = null // Guarda la mesa creada o modificada durante la prueba.
    this.queries = [] // Registra las sentencias SQL ejecutadas.
  } // Cierra el constructor.

  // Simula el método query del cliente de base de datos.
  async query(sql, values = []) {
    const statement = sql.replace(/\s+/g, ' ').trim() // Normaliza los espacios de la sentencia para compararla.
    this.queries.push(statement) // Guarda la sentencia normalizada.

    // Responde a la inserción de una mesa con su token cifrado y hasheado.
    if (statement.startsWith('INSERT INTO dining_tables')) {
      // Extrae en orden los valores de la inserción de la mesa.
      const [
        numero, // Número de la mesa.
        capacidad, // Capacidad de la mesa.
        zona, // Zona donde se ubica la mesa.
        tokenHash, // Hash del token del QR.
        tokenCiphertext, // Token cifrado del QR.
        tokenIv, // Vector de inicialización del cifrado.
        tokenAuthTag, // Etiqueta de autenticación del cifrado.
      ] = values // Toma los valores de la consulta parametrizada.
      // Construye la mesa almacenada a partir de los valores recibidos.
      this.table = {
        id: TABLE_ID, // Identificador fijo de la mesa.
        numero, // Número de la mesa.
        capacidad, // Capacidad de la mesa.
        zona, // Zona de la mesa.
        estado: 'libre', // Estado inicial de la mesa.
        created_at: '2026-11-28T12:00:00Z', // Fecha fija de creación.
        qr_token_hash: tokenHash, // Guarda únicamente el hash del token.
        qr_token_ciphertext: tokenCiphertext, // Guarda el token cifrado para recuperarlo después.
        qr_token_iv: tokenIv, // Guarda el vector de inicialización.
        qr_token_auth_tag: tokenAuthTag, // Guarda la etiqueta de autenticación.
      } // Cierra la mesa almacenada.
      const { qr_token_hash, ...publicTable } = this.table // Separa el hash para no devolverlo en la respuesta pública.
      return { rows: [publicTable], rowCount: 1 } // Devuelve la mesa sin el hash del token.
    } // Cierra la inserción de mesa.

    // Responde a la actualización del token QR de una mesa existente.
    if (statement.startsWith('UPDATE dining_tables SET qr_token_hash')) {
      const [tokenHash, tokenCiphertext, tokenIv, tokenAuthTag, id] = values // Extrae los nuevos datos del token y el id de la mesa.
      // Comprueba que la mesa indicada exista en la base simulada.
      if (!this.table || this.table.id !== id) {
        return { rows: [], rowCount: 0 } // Devuelve sin filas si no existe la mesa.
      } // Cierra la comprobación de existencia de la mesa.
      this.table.qr_token_hash = tokenHash // Actualiza el hash del token QR.
      this.table.qr_token_ciphertext = tokenCiphertext // Actualiza el token cifrado.
      this.table.qr_token_iv = tokenIv // Actualiza el vector de inicialización.
      this.table.qr_token_auth_tag = tokenAuthTag // Actualiza la etiqueta de autenticación.
      // Devuelve una versión pública de la mesa actualizada.
      return {
        rows: [{ id: this.table.id, numero: this.table.numero, zona: this.table.zona }], // Incluye solo id, número y zona.
        rowCount: 1, // Indica que se actualizó una fila.
      } // Cierra el resultado de la actualización.
    } // Cierra la actualización del token QR.

    // Responde a la consulta del token cifrado de una mesa por su identificador.
    if (statement.startsWith('SELECT id, numero, zona, qr_token_ciphertext')) {
      const table = this.table?.id === values[0] ? this.table : null // Busca la mesa solo si el id coincide.
      return { rows: table ? [{ ...table }] : [], rowCount: table ? 1 : 0 } // Devuelve una copia de la mesa o una lista vacía.
    } // Cierra la consulta del token cifrado.

    // Responde a la consulta del listado de mesas con su token cifrado.
    if (statement.startsWith('SELECT id, numero, zona, (qr_token_hash IS NOT NULL)')) {
      // Prepara la lista de mesas devuelta por la consulta.
      const rows = this.table
        // Inicia la fila de la mesa cuando existe.
        ? [{
            id: this.table.id, // Identificador de la mesa.
            numero: this.table.numero, // Número de la mesa.
            zona: this.table.zona, // Zona de la mesa.
            has_qr: Boolean(this.table.qr_token_hash), // Indica si la mesa tiene un token QR guardado.
            qr_token_ciphertext: this.table.qr_token_ciphertext, // Token cifrado de la mesa.
            qr_token_iv: this.table.qr_token_iv, // Vector de inicialización del cifrado.
            qr_token_auth_tag: this.table.qr_token_auth_tag, // Etiqueta de autenticación del cifrado.
          }] // Cierra la fila de la mesa.
        : [] // Devuelve una lista vacía cuando no hay mesa.
      return { rows, rowCount: rows.length } // Devuelve las filas y su cantidad.
    } // Cierra la consulta del listado de mesas.

    throw new Error(`Consulta no simulada: ${statement}`) // Falla si aparece una consulta no prevista.
  } // Cierra la implementación simulada de query.
} // Cierra la clase MemoryDatabase.

// Crea un servidor HTTP de prueba con el router de mesas y las variables de entorno necesarias.
async function createTestServer(t, database, emissions) {
  process.env.JWT_SECRET = JWT_SECRET // Define el secreto usado para verificar los JWT.
  process.env.STOREFRONT_URL = 'https://carta.example/' // Define la URL pública base del storefront.
  process.env.STOREFRONT_IDEMPOTENCY_ENCRYPTION_KEY = ENCRYPTION_KEY // Define la clave de cifrado usada por el router.
  const app = express() // Crea una aplicación Express para las pruebas.
  app.use(express.json()) // Habilita el análisis automático de cuerpos JSON.
  // Monta el router de mesas bajo el prefijo de la API correspondiente.
  app.use(
    '/api/tables', // Establece el prefijo de URL para todas las rutas de mesas.
    // Construye el router inyectando la base y la función de emisión.
    tablesRouter.createTablesRouter({
      database, // Inyecta la base de datos simulada.
      emitToStaffFn: (...args) => emissions.push(args), // Registra los eventos emitidos al personal.
    }), // Cierra la configuración del router.
  ) // Cierra el montaje del router en la aplicación.

  const server = http.createServer(app) // Crea el servidor HTTP que atiende la aplicación.
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)) // Escucha en un puerto aleatorio y espera a que esté listo.
  // Registra el cierre del servidor para que no quede abierto al terminar la prueba.
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve())) // Cierra el servidor y rechaza o resuelve según el error.
  })) // Cierra el registro de limpieza del servidor.

  // Define una función que construye cabeceras con un JWT firmado para el rol indicado.
  const headers = (role) => ({
    Authorization: `Bearer ${jwt.sign({ id: 'test-user', rol: role }, JWT_SECRET)}`, // Firma un token con el rol solicitado.
  }) // Cierra la función que genera las cabeceras.

  // Devuelve la URL base del servidor y la función para generar cabeceras.
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/tables`, // Construye la URL base con el puerto asignado.
    headers, // Expone la función que crea las cabeceras autenticadas.
  } // Cierra el objeto devuelto por createTestServer.
} // Cierra la función createTestServer.

// Prueba que crear una mesa guarde el hash y el token cifrado para recuperar el QR después.
test('crear una mesa guarda hash y token cifrado para recuperar el QR después', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada vacía.
  const emissions = [] // Acumula los eventos emitidos por el router.
  const { baseUrl, headers } = await createTestServer(t, database, emissions) // Levanta el servidor de prueba.

  // Envía una solicitud autenticada como administrador para crear una mesa.
  const response = await fetch(baseUrl, {
    method: 'POST', // Usa el método POST para crear la mesa.
    headers: { ...headers('admin'), 'Content-Type': 'application/json' }, // Incluye el JWT de admin y el tipo de contenido.
    body: JSON.stringify({ numero: 12, capacidad: 4, zona: 'Salón' }), // Serializa los datos de la mesa nueva.
  }) // Cierra la solicitud de creación de mesa.

  assert.equal(response.status, 201) // Comprueba que la mesa se haya creado.
  const result = await response.json() // Lee la respuesta JSON con los datos públicos y el QR.
  assert.equal(result.numero, 12) // Comprueba que se devuelva el número solicitado.
  assert.match(result.qr.token, /^[0-9a-f]{64}$/) // Comprueba que el token del QR tenga 64 caracteres hexadecimales.
  assert.equal(result.qr.url, `https://carta.example/?mesa=${result.qr.token}`) // Comprueba que la URL incluya el token generado.
  // Comprueba que el hash almacenado corresponda al token devuelto.
  assert.equal(
    database.table.qr_token_hash, // Hash guardado en la base simulada.
    createHash('sha256').update(result.qr.token, 'utf8').digest('hex'), // Hash SHA-256 calculado del token.
  ) // Cierra la comparación del hash almacenado.
  assert.notEqual(database.table.qr_token_hash, result.qr.token) // Comprueba que el hash no sea el token en claro.
  assert.notDeepEqual(database.table.qr_token_ciphertext, Buffer.from(result.qr.token)) // Comprueba que el token cifrado no sea el texto plano.
  // Comprueba que el token cifrado pueda descifrarse recuperando el QR original.
  assert.equal(
    // Inicia el descifrado del token almacenado.
    decryptValue(
      // Inicia el objeto con los datos del cifrado.
      {
        ciphertext: database.table.qr_token_ciphertext, // Texto cifrado guardado.
        iv: database.table.qr_token_iv, // Vector de inicialización guardado.
        authTag: database.table.qr_token_auth_tag, // Etiqueta de autenticación guardada.
      }, // Cierra los datos del cifrado.
      ENCRYPTION_KEY, // Clave usada para descifrar.
    ), // Cierra la llamada a decryptValue.
    result.qr.token, // Token esperado tras el descifrado.
  ) // Cierra la comprobación del descifrado.
  assert.equal(Object.hasOwn(result, 'qr_token_hash'), false) // Comprueba que la respuesta no exponga el hash del token.
  assert.equal(emissions[0][0], 'tables:updated') // Comprueba que se emitiera el evento de actualización de mesas.
  assert.equal(Object.hasOwn(emissions[0][1], 'qr_token_hash'), false) // Comprueba que el evento tampoco exponga el hash.

  // Solicita recuperar el token QR de la mesa creada como administrador.
  const recoveredResponse = await fetch(`${baseUrl}/${TABLE_ID}/qr-token`, {
    headers: headers('admin'), // Envía el JWT con rol de administrador.
  }) // Cierra la solicitud de recuperación del token.
  assert.equal(recoveredResponse.status, 200) // Comprueba que la recuperación sea exitosa.
  const recovered = await recoveredResponse.json() // Lee el token y la URL recuperados.
  assert.equal(recovered.token, result.qr.token) // Comprueba que el token recuperado sea el mismo.
  assert.equal(recovered.url, result.qr.url) // Comprueba que la URL recuperada sea la misma.

  const listResponse = await fetch(`${baseUrl}/qr`, { headers: headers('admin') }) // Solicita el listado de QR como administrador.
  assert.equal(listResponse.status, 200) // Comprueba que el listado sea exitoso.
  const listed = await listResponse.json() // Lee el listado devuelto.
  assert.equal(listed.length, 1) // Comprueba que aparezca una sola mesa.
  assert.equal(listed[0].qr.token, result.qr.token) // Comprueba que el listado incluya el token correcto.
  assert.equal(listed[0].qr_persisted, true) // Comprueba que se marque el QR como persistido.
}) // Cierra la prueba de creación de mesa con QR.

// Prueba que solo un administrador pueda reemplazar el QR de una mesa existente.
test('solo Admin puede reemplazar el QR de una mesa existente', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada vacía.
  const emissions = [] // Acumula los eventos emitidos por el router.
  const { baseUrl, headers } = await createTestServer(t, database, emissions) // Levanta el servidor de prueba.
  // Prepara una mesa existente con un token QR antiguo.
  database.table = {
    id: TABLE_ID, // Identificador de la mesa.
    numero: 12, // Número de la mesa.
    zona: 'Salón', // Zona de la mesa.
    qr_token_hash: 'old-hash', // Hash anterior del token QR.
  } // Cierra la mesa existente.

  // Intenta reemplazar el QR con el rol mozo, que no debe estar autorizado.
  const denied = await fetch(`${baseUrl}/${TABLE_ID}/qr-token`, {
    method: 'POST', // Usa el método POST para pedir un nuevo token.
    headers: headers('mozo'), // Envía el JWT con rol de mozo.
  }) // Cierra la solicitud rechazada.
  assert.equal(denied.status, 403) // Comprueba que el acceso sea denegado.

  // Repite la solicitud con el rol de administrador.
  const response = await fetch(`${baseUrl}/${TABLE_ID}/qr-token`, {
    method: 'POST', // Usa el método POST para pedir un nuevo token.
    headers: headers('admin'), // Envía el JWT con rol de administrador.
  }) // Cierra la solicitud autorizada.
  assert.equal(response.status, 200) // Comprueba que la solicitud sea exitosa.

  const result = await response.json() // Lee el nuevo token y su URL.
  assert.match(result.token, /^[0-9a-f]{64}$/) // Comprueba que el nuevo token tenga 64 caracteres hexadecimales.
  assert.equal(result.mesa.id, TABLE_ID) // Comprueba que se devuelva la mesa correcta.
  assert.equal(database.table.qr_token_hash, createHash('sha256').update(result.token, 'utf8').digest('hex')) // Comprueba que el hash almacenado corresponda al nuevo token.
  assert.notEqual(database.table.qr_token_hash, 'old-hash') // Comprueba que el hash anterior haya sido reemplazado.
  assert.equal(new URL(result.url).searchParams.get('mesa'), result.token) // Comprueba que la URL contenga el nuevo token.
  // Comprueba que el token cifrado pueda descifrarse recuperando el QR nuevo.
  assert.equal(
    // Inicia el descifrado del token almacenado.
    decryptValue(
      // Inicia el objeto con los datos del cifrado.
      {
        ciphertext: database.table.qr_token_ciphertext, // Texto cifrado guardado.
        iv: database.table.qr_token_iv, // Vector de inicialización guardado.
        authTag: database.table.qr_token_auth_tag, // Etiqueta de autenticación guardada.
      }, // Cierra los datos del cifrado.
      ENCRYPTION_KEY, // Clave usada para descifrar.
    ), // Cierra la llamada a decryptValue.
    result.token, // Token esperado tras el descifrado.
  ) // Cierra la comprobación del descifrado.
}) // Cierra la prueba de reemplazo de QR por administrador.

// Prueba que un QR antiguo sin copia cifrada obligue a regenerarlo para persistirlo.
test('un QR antiguo sin copia cifrada requiere regeneración para persistirlo', async (t) => {
  const database = new MemoryDatabase() // Crea una base simulada vacía.
  const emissions = [] // Acumula los eventos emitidos por el router.
  const { baseUrl, headers } = await createTestServer(t, database, emissions) // Levanta el servidor de prueba.
  // Prepara una mesa con hash antiguo pero sin datos de cifrado del token.
  database.table = {
    id: TABLE_ID, // Identificador de la mesa.
    numero: 12, // Número de la mesa.
    zona: 'Salón', // Zona de la mesa.
    qr_token_hash: 'old-hash', // Hash anterior del token QR.
    qr_token_ciphertext: null, // No hay copia cifrada del token.
    qr_token_iv: null, // No hay vector de inicialización.
    qr_token_auth_tag: null, // No hay etiqueta de autenticación.
  } // Cierra la mesa con el QR antiguo.

  // Solicita recuperar el token QR sin haber proporcionado una copia cifrada.
  const response = await fetch(`${baseUrl}/${TABLE_ID}/qr-token`, {
    headers: headers('admin'), // Envía el JWT con rol de administrador.
  }) // Cierra la solicitud de recuperación.
  assert.equal(response.status, 409) // Comprueba que la solicitud sea rechazada por conflicto.
  assert.match((await response.json()).message, /genera uno nuevo/) // Comprueba que el mensaje pida generar un QR nuevo.
}) // Cierra la prueba de QR antiguo sin copia cifrada.
