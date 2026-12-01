const { Pool } = require("pg"); // Importa la clase Pool de pg para gestionar conexiones a PostgreSQL.
const p = new Pool({ connectionString: process.env.DATABASE_URL }); // Crea el pool usando la URL de base de datos del entorno.
p.query("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position", ["payments"]) // Consulta columnas de payments ($1) con nombre, tipo y nulabilidad ordenados por posición.
  .then(r => console.table(r.rows)) // Muestra en tabla las filas devueltas por la consulta de pagos.
  .catch(console.error) // Imprime cualquier error ocurrido en la consulta o en el then.
  .finally(() => p.end()); // Cierra el pool al finalizar, haya o no error.
