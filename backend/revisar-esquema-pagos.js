const { Pool } = require("pg"); // Importa la clase Pool de pg para crear el pool de conexiones.
const p = new Pool({ connectionString: process.env.DATABASE_URL }); // Crea el pool con la URL de base de datos del entorno.

// Define revisar: consulta enums y columnas de orders y las muestra por consola.
async function revisar() {
// Consulta enums: tipo y valor de pg_enum unido a pg_type, ordenado por tipo y orden interno.
  const enums = await p.query(`
    SELECT t.typname AS tipo, e.enumlabel AS valor
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    ORDER BY t.typname, e.enumsortorder
  `); // Cierra el template literal y la consulta de enums.
  console.log("VALORES PERMITIDOS:"); // Imprime el encabezado de la tabla de valores permitidos.
  console.table(enums.rows); // Muestra como tabla las filas devueltas por la consulta de enums.

// Consulta columnas de orders: nombre, tipo y nulabilidad, ordenadas por posición.
  const orders = await p.query(`
    SELECT column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_name = 'orders'
    ORDER BY ordinal_position
  `); // Cierra el template literal y la consulta de columnas.
  console.log("COLUMNAS DE ORDERS:"); // Imprime el encabezado de la tabla de columnas de orders.
  console.table(orders.rows); // Muestra como tabla las filas devueltas por la consulta de columnas.
} // Cierra la función asíncrona revisar.

revisar().catch(console.error).finally(() => p.end()); // Ejecuta revisar, informa errores y cierra el pool al terminar.
