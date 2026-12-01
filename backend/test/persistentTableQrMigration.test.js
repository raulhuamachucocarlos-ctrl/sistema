// Importa aserciones estrictas de Node para validar el contenido de la migración.
const assert = require('node:assert/strict')
// Importa el sistema de archivos para leer el SQL de la migración.
const fs = require('node:fs')
// Importa utilidades de rutas para localizar el archivo de migración.
const path = require('node:path')
// Importa el runner de pruebas nativo de Node.
const test = require('node:test')

// Verifica que la migración de QR persistentes solo añada columnas y una validación.
test('la migración de QR persistentes solo agrega columnas y una validación aditiva', () => {
  // Lee el archivo SQL de la migración de QR persistentes.
  const migration = fs.readFileSync(
    path.join(__dirname, '../src/db/migrations/20261128_persistent_table_qr.sql'), // Compone la ruta absoluta al SQL.
    'utf8', // Lee el archivo como texto UTF-8.
  ) // Cierra la lectura del archivo de migración.

  assert.match(migration, /ADD COLUMN IF NOT EXISTS qr_token_ciphertext BYTEA/) // Verifica la columna del texto cifrado.
  assert.match(migration, /ADD COLUMN IF NOT EXISTS qr_token_iv BYTEA/) // Verifica la columna del vector de inicialización.
  assert.match(migration, /ADD COLUMN IF NOT EXISTS qr_token_auth_tag BYTEA/) // Verifica la columna de la etiqueta de autenticación.
  assert.match(migration, /dining_tables_qr_token_encryption_check/) // Verifica la restricción de cifrado añadida.
  assert.doesNotMatch(migration, /\b(DELETE|TRUNCATE|DROP)\b/i) // Verifica que no haya sentencias destructivas.
}) // Cierra la prueba de la migración de QR persistentes.
