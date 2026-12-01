// Script de inicialización de la base de datos Menu4D //
// 1) Crea la BD si no existe  2) Aplica el schema.sql //
const fs = require('fs'); // Carga el sistema de archivos para leer el esquema //
const path = require('path'); // Carga utilidades para resolver la ruta del esquema //
const { Client } = require('pg'); // Carga el cliente directo de PostgreSQL //
require('dotenv').config(); // Carga DATABASE_URL desde el archivo .env //

// Se conecta a "postgres" y crea la base menu4d si hace falta //
// Define la rutina que garantiza la existencia de la base de datos //
async function ensureDatabase() {
  const url = new URL(process.env.DATABASE_URL); // Parsea la URL de conexión configurada //
  const dbName = url.pathname.replace('/', ''); // Nombre de la BD //
  // Compone una URL administrativa hacia postgres con los datos de la URL original //
  const adminUrl = `${url.protocol}//${url.username}:${url.password}@${url.hostname}:${url.port || 5432}/postgres`;

  const admin = new Client({ connectionString: adminUrl }); // Crea el cliente administrativo //
  await admin.connect(); // Abre la conexión con PostgreSQL //
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]); // Consulta si la base ya existe //
  // Crea la base solo cuando no hay resultados //
  if (exists.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${dbName}"`); // Ejecuta CREATE DATABASE con el nombre calculado //
    console.log(`Base de datos "${dbName}" creada.`); // Informa que la base fue creada //
  // Informa el caso en que la base ya estaba presente //
  } else {
    console.log(`Base de datos "${dbName}" ya existe.`); // Avisa que no es necesario crearla //
  } // Cierra la decisión de creación //
  await admin.end(); // Cierra la conexión administrativa //
} // Cierra ensureDatabase //

// Ejecuta el SQL del esquema (tablas, enums, índices) //
// Define la rutina que aplica schema.sql usando el pool //
async function runSchema() {
  const pool = require('./pool'); // Carga el pool compartido de conexiones //
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'); // Lee el SQL del esquema //
  await pool.query(schema); // Ejecuta todas las sentencias del esquema //
  console.log('Esquema aplicado correctamente.'); // Confirma que el esquema se aplicó //
  await pool.end(); // Cierra el pool para terminar el proceso //
} // Cierra runSchema //

// Ejecuta ambas rutinas en orden y controla el código de salida //
(async () => {
  // Ejecuta la secuencia dentro de un bloque controlado //
  try {
    // En bases gestionadas (Neon, Supabase, etc.) no siempre se puede conectar
    // a la base "postgres" para crear otra: si falla, seguimos con la existente.
    try {
      await ensureDatabase(); // Asegura que la base exista //
    } catch (err) {
      console.warn(
        'No se pudo verificar/crear la base; se usará la existente:',
        err.message, // Avisa del fallo sin detener la inicialización //
      );
    } // Cierra la tolerancia para bases gestionadas //
    await runSchema(); // Aplica el esquema sobre la base //
    process.exit(0); // Termina con éxito //
  // Captura cualquier fallo de inicialización //
  } catch (err) {
    console.error('Error al inicializar BD:', err.message); // Muestra el mensaje del error //
    process.exit(1); // Termina con código de fallo //
  } // Cierra el bloque try/catch //
})(); // Cierra y ejecuta la función asíncrona inmediata //
