const fs = require('node:fs') // Carga el sistema de archivos para leer migraciones //
const path = require('node:path') // Carga utilidades para construir rutas //
const { createHash } = require('node:crypto') // Carga SHA-256 para calcular checksums //
require('dotenv').config() // Carga la configuración de entorno //

// Exige la URL de base de datos antes de continuar //
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL es obligatorio para aplicar migraciones') // Detiene la ejecución si falta la URL //
} // Cierra la validación de la variable obligatoria //

// Obtiene el nombre exacto de la base declarada en la URL //
const databaseFromUrl = decodeURIComponent(
  new URL(process.env.DATABASE_URL).pathname.replace(/^\/+/, ''), // Quita barras iniciales del path //
) // Cierra el cálculo del nombre de base //

// Busca el argumento de confirmación explícita de base //
const confirmArgument = process.argv.find((argument) =>
  argument.startsWith('--confirm-database='), // Detecta el prefijo de confirmación //
) // Cierra la búsqueda del argumento //
const confirmedDatabase = confirmArgument && confirmArgument.split('=')[1] // Extrae el nombre confirmado //
const applyRequested = process.argv.includes('--apply') // Detecta la solicitud de aplicación //

// Sin --apply o sin confirmación, solo se muestran las instrucciones //
if (!applyRequested || !confirmedDatabase) {
  // Muestra cómo invocar el script de forma segura //
  console.error(
    'No se aplicó SQL. Revisa las migraciones y vuelve a ejecutar con --apply --confirm-database=<nombre exacto de la base>.', // Indica los parámetros obligatorios //
  ) // Cierra el mensaje de error //
  process.exitCode = 2 // Marca salida con código 2 //
// Comprueba que la confirmación coincida con la URL //
} else if (confirmedDatabase !== databaseFromUrl) {
  // Lanza un error si los nombres no coinciden //
  throw new Error(
    `La confirmación "${confirmedDatabase}" no coincide con la base indicada por DATABASE_URL`, // Explica la discrepancia detectada //
  ) // Cierra el error de confirmación //
} // Cierra la validación de parámetros //

const pool = require('./pool') // Carga el pool de conexiones //
const MIGRATIONS_DIR = path.join(__dirname, 'migrations') // Resuelve la carpeta de migraciones //

// Aplica todas las migraciones pendientes dentro de transacciones //
async function applyMigrations() {
  const client = await pool.connect() // Toma una conexión del pool //
  try {
    const { rows: databaseRows } = await client.query('SELECT current_database() AS name') // Consulta la base activa //
    // Verifica que apunte a la base confirmada //
    if (databaseRows[0].name !== confirmedDatabase) {
      // Lanza error si la conexión es distinta a la esperada //
      throw new Error(
        `La conexión apunta a "${databaseRows[0].name}", no a "${confirmedDatabase}"`, // Muestra la base real y la esperada //
      ) // Cierra el error de base incorrecta //
    } // Cierra la comprobación de base activa //

    // Crea la tabla de control si aún no existe //
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `) // Cierra la consulta que crea schema_migrations //

    // Lista, filtra y ordena los archivos SQL de migración //
    const files = fs
      .readdirSync(MIGRATIONS_DIR) // Lee el contenido de la carpeta de migraciones //
      .filter((file) => file.endsWith('.sql')) // Conserva solo archivos SQL //
      .sort() // Ordena los nombres para aplicar en orden determinista //

    // Procesa cada migración en orden //
    for (const file of files) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8') // Lee el contenido SQL del archivo //
      const checksum = createHash('sha256').update(sql, 'utf8').digest('hex') // Calcula el hash del contenido //
      await client.query('BEGIN') // Inicia la transacción de la migración //
      try {
        // Consulta si la migración ya fue aplicada //
        const applied = await client.query(
          'SELECT checksum FROM schema_migrations WHERE version = $1', // Busca por nombre de archivo //
          [file], // Pasa el nombre como parámetro seguro //
        ) // Cierra la consulta de migración aplicada //
        // Existe un registro previo para esta migración //
        if (applied.rows[0]) {
          // Detecta cambios en una migración ya aplicada //
          if (applied.rows[0].checksum.trim() !== checksum) {
            throw new Error(`La migración aplicada ${file} fue modificada`) // Rechaza la migración alterada //
          } // Cierra la validación del checksum //
          await client.query('COMMIT') // Confirma la transacción sin cambios //
          continue // Pasa a la siguiente migración //
        } // Cierra el caso de migración ya aplicada //

        await client.query(sql) // Ejecuta el SQL de la migración pendiente //
        // Registra la migración aplicada //
        await client.query(
          'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', // Inserta versión y checksum //
          [file, checksum], // Pasa los valores como parámetros //
        ) // Cierra la consulta de registro //
        await client.query('COMMIT') // Confirma la transacción de la migración //
        console.log(`Migración aplicada: ${file}`) // Informa el nombre de la migración aplicada //
      // Captura fallos durante la migración //
      } catch (error) {
        await client.query('ROLLBACK') // Deshace los cambios de la transacción //
        throw error // Propaga el error para detener el proceso //
      } // Cierra el manejo de errores de la migración //
    } // Cierra el recorrido de archivos //
  // Garantiza la liberación de recursos //
  } finally {
    client.release() // Devuelve la conexión al pool //
    await pool.end() // Cierra el pool al terminar //
  } // Cierra el bloque finally //
} // Cierra applyMigrations //

// Ejecuta las migraciones solo con confirmación válida //
if (applyRequested && confirmedDatabase === databaseFromUrl) {
  // Captura fallos globales de la aplicación //
  applyMigrations().catch((error) => {
    console.error('No se pudieron aplicar las migraciones:', error.message) // Registra el motivo del fallo //
    process.exitCode = 1 // Marca salida con código 1 //
  }) // Cierra el manejo de errores de applyMigrations //
} // Cierra la condición de ejecución //
