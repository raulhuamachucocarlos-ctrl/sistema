const { Pool } = require("pg"); // Importa la clase Pool de pg para abrir conexiones a PostgreSQL.
const p = new Pool({ connectionString: process.env.DATABASE_URL }); // Crea el pool con la URL de base de datos del entorno.

// Consulta columnas de tablas con notif en public; ordena por tabla y posición (SQL en el literal).
p.query(`
  SELECT table_name, column_name, data_type, is_nullable
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name ILIKE '%notif%'
  ORDER BY table_name, ordinal_position
`) // Cierra el literal SQL y la llamada, dejando abierta la cadena de promesas.
.then(r => console.table(r.rows)) // Muestra como tabla las filas devueltas por la consulta.
.catch(console.error) // Imprime por consola cualquier error de la consulta o del then.
.finally(() => p.end()); // Cierra el pool siempre, incluso si hubo error, al terminar la cadena.
