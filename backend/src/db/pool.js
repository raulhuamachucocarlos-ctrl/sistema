// Pool de conexiones a PostgreSQL //
// Reutiliza conexiones para no abrir una nueva en cada consulta //
const { Pool } = require('pg'); // Carga la clase Pool del driver de PostgreSQL //
require('dotenv').config(); // Carga variables desde .env //

// Crea el pool usando la cadena de conexión configurada //
const pool = new Pool({
  connectionString: process.env.DATABASE_URL, // URL completa de la BD Menu4D //
}); // Cierra la configuración del pool //

// Escucha errores inesperados del cliente idle //
pool.on('error', (err) => {
  console.error('Error inesperado en PostgreSQL:', err); // Registra el error del pool en consola //
}); // Cierra el manejador de errores del pool //

module.exports = pool; // Exporta el pool para usarlo en rutas y seeds //
