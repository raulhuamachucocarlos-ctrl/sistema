// Importa aserciones estrictas de Node para validar el contenido de la migración.
const assert = require('node:assert/strict')
// Importa el sistema de archivos para leer el SQL de la migración.
const fs = require('node:fs')
// Importa utilidades de rutas para localizar el archivo de migración.
const path = require('node:path')
// Importa el runner de pruebas nativo de Node.
const test = require('node:test')

// Verifica que la migración compruebe duplicados antes de crear la restricción única.
test('la migración detecta pagos duplicados antes de añadir la restricción única', () => {
  // Lee el archivo SQL de la migración de pagos.
  const migration = fs.readFileSync(
    path.join(__dirname, '../src/db/migrations/20261126_payments_order_unique.sql'), // Compone la ruta absoluta al SQL.
    'utf8', // Lee el archivo como texto UTF-8.
  ) // Cierra la lectura del archivo de migración.
  const duplicateCheck = migration.indexOf('HAVING COUNT(*) > 1') // Localiza la detección de pedidos duplicados.
  const failure = migration.indexOf('RAISE EXCEPTION') // Localiza el fallo explícito cuando hay duplicados.
  // Busca la sentencia que añade la restricción única.
  const uniqueConstraint = migration.indexOf(
    'ADD CONSTRAINT payments_order_id_unique UNIQUE (order_id)', // Texto exacto de la restricción esperada.
  ) // Cierra la búsqueda de la restricción única.

  assert.notEqual(duplicateCheck, -1) // Verifica que exista la comprobación de duplicados.
  assert.notEqual(failure, -1) // Verifica que exista el lanzamiento de excepción.
  assert.notEqual(uniqueConstraint, -1) // Verifica que exista la restricción única.
  assert.ok(duplicateCheck < failure) // Verifica que la detección preceda al fallo.
  assert.ok(failure < uniqueConstraint) // Verifica que el fallo preceda a la restricción.
  assert.doesNotMatch(migration, /\b(DELETE|TRUNCATE|DROP)\b/i) // Verifica que no haya sentencias destructivas.
}) // Cierra la prueba de la migración de pagos.
