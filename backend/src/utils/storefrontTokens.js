// Importa las primitivas criptográficas necesarias desde Node //
const {
  createCipheriv, // Crea el cifrador AES-GCM //
  createDecipheriv, // Crea el descifrador AES-GCM //
  createHash, // Calcula hashes SHA-256 //
  randomBytes, // Genera bytes aleatorios seguros //
} = require('node:crypto') // Carga el módulo nativo de criptografía //

// Genera un token opaco aleatorio en hexadecimal //
function createOpaqueToken() {
  return randomBytes(32).toString('hex') // Devuelve 64 caracteres hexadecimales //
} // Cierra createOpaqueToken //

// Hasha un token opaco de forma determinista //
function hashOpaqueToken(token) {
  return createHash('sha256').update(token.toLowerCase(), 'utf8').digest('hex') // Normaliza y devuelve el SHA-256 //
} // Cierra hashOpaqueToken //

// Convierte la clave base64 configurada en una clave de 32 bytes //
function readEncryptionKey(value) {
  const key = Buffer.from(value || '', 'base64') // Decodifica la clave desde Base64 //
  // Verifica que AES-256 reciba exactamente 32 bytes //
  if (key.length !== 32) {
    // Prepara un error de configuración //
    const error = new Error(
      'STOREFRONT_IDEMPOTENCY_ENCRYPTION_KEY debe ser una clave base64 de 32 bytes', // Explica el formato esperado de la clave //
    ) // Cierra la creación del error //
    error.status = 503 // Marca el error como servicio no disponible //
    throw error // Lanza el error para detener la operación //
  } // Cierra la validación de la clave //
  return key // Devuelve la clave ya decodificada //
} // Cierra readEncryptionKey //

// Cifra un valor con AES-256-GCM y devuelve los componentes necesarios //
function encryptValue(value, encodedKey) {
  const iv = randomBytes(12) // Genera un vector de inicialización único de 12 bytes //
  const cipher = createCipheriv('aes-256-gcm', readEncryptionKey(encodedKey), iv) // Inicializa el cifrador autenticado //
  // Concatena el resultado parcial y el bloque final del cifrado //
  const ciphertext = Buffer.concat([
    cipher.update(value, 'utf8'), // Cifra el texto de entrada como UTF-8 //
    cipher.final(), // Termina el cifrado y obtiene el último bloque //
  ]) // Cierra la concatenación del texto cifrado //
  return { ciphertext, iv, authTag: cipher.getAuthTag() } // Devuelve cifrado, IV y etiqueta de autenticación //
} // Cierra encryptValue //

// Descifra un valor previamente cifrado con AES-256-GCM //
function decryptValue(encrypted, encodedKey) {
  // Inicializa el descifrador con algoritmo, clave e IV //
  const decipher = createDecipheriv(
    'aes-256-gcm', // Usa el mismo algoritmo del cifrado //
    readEncryptionKey(encodedKey), // Decodifica la clave configurada //
    encrypted.iv, // Reutiliza el vector de inicialización guardado //
  ) // Cierra la creación del descifrador //
  decipher.setAuthTag(encrypted.authTag) // Verifica la integridad con la etiqueta guardada //
  // Concatena los bloques descifrados y los convierte a texto //
  return Buffer.concat([
    decipher.update(encrypted.ciphertext), // Descifra el texto cifrado //
    decipher.final(), // Verifica el cierre y obtiene el bloque final //
  ]).toString('utf8') // Convierte el resultado binario a cadena UTF-8 //
} // Cierra decryptValue //

// Exporta las utilidades de token y cifrado //
module.exports = {
  createOpaqueToken, // Expone la generación de tokens opacos //
  decryptValue, // Expone el descifrado de valores //
  encryptValue, // Expone el cifrado de valores //
  hashOpaqueToken, // Expone el hash de tokens //
} // Cierra el objeto de exportaciones //
