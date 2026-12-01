// Datos iniciales de demostración para Picantería Sabor Arequipeño //
const bcrypt = require('bcryptjs'); // Carga bcryptjs para generar el hash de la contraseña demo
const pool = require('./pool'); // Carga el pool de conexiones a PostgreSQL
require('dotenv').config(); // Carga las variables de entorno desde el archivo .env

// Define la función asíncrona que siembra los datos de demostración.
async function seed() {
  const client = await pool.connect(); // Obtiene un cliente del pool para ejecutar la carga
  // Inicia el bloque protegido: cualquier fallo revierte la transacción.
  try {
    await client.query('BEGIN'); // Transacción: todo o nada //

    // Contraseña compartida de demo para todos los roles //
    const password = await bcrypt.hash('admin123', 10); // Genera el hash de la clave demo con 10 rondas

    // Usuarios por rol: admin, cocina, mozo, cajero, gestor_menu //
    // Define los cinco usuarios demo con nombre, correo y rol.
    const users = [
      ['Administrador Menu4D', 'admin@saborarequipeno.pe', 'admin'], // Usuario con rol administrador
      ['Chef Cocina', 'cocina@saborarequipeno.pe', 'cocina'], // Usuario con rol de cocina
      ['Mozo Andrés', 'mozo@saborarequipeno.pe', 'mozo'], // Usuario con rol de mozo
      ['Cajera Lucía', 'caja@saborarequipeno.pe', 'cajero'], // Usuario con rol de cajero
      ['Gestor Menú', 'menu@saborarequipeno.pe', 'gestor_menu'], // Usuario con rol de gestión de menú
    ]; // Cierra el arreglo de usuarios demo

    // Recorre la lista de usuarios y los inserta o actualiza.
    for (const [nombre, email, rol] of users) {
      // Ejecuta la inserción de cada usuario.
      await client.query(
        // Si el email ya existe, actualiza también el hash (útil para resetear demo) //
        // Bloque SQL: inserta nombre, email, hash y rol; ON CONFLICT reemplaza valores y reactiva al usuario.
        `INSERT INTO users (nombre, email, password_hash, rol)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET
           nombre = EXCLUDED.nombre,
           rol = EXCLUDED.rol,
           password_hash = EXCLUDED.password_hash,
           activo = TRUE`,
        [nombre, email, password, rol] // Entrega los cuatro valores placeholder
      ); // Cierra la consulta de usuario
    } // Cierra el recorrido de usuarios

    // Categorías del menú arequipeño //
    // Define el arreglo de categorías con nombre, descripción y orden.
    const categories = [
      ['Entradas', 'Para abrir el apetito', 1], // Categoría de entradas, orden 1
      ['Platos de fondo', 'Clásicos arequipeños', 2], // Categoría de fondos, orden 2
      ['Guisos', 'Tradición al fuego lento', 3], // Categoría de guisos, orden 3
      ['Bebidas', 'Refrescantes y chicha', 4], // Categoría de bebidas, orden 4
      ['Postres', 'Dulce final', 5], // Categoría de postres, orden 5
    ]; // Cierra el arreglo de categorías

    const categoryIds = {}; // Objeto para guardar el id de cada categoría por nombre
    // Recorre las categorías para insertarlas y guardar sus ids.
    for (const [nombre, descripcion, orden] of categories) {
      // Ejecuta la consulta y toma las filas devueltas.
      const { rows } = await client.query(
        // Bloque SQL: inserta o actualiza la categoría y devuelve id y nombre; las líneas interiores mapean descripción y orden.
        `INSERT INTO categories (nombre, descripcion, orden)
         VALUES ($1, $2, $3)
         ON CONFLICT (nombre) DO UPDATE SET descripcion = EXCLUDED.descripcion
         RETURNING id, nombre`,
        [nombre, descripcion, orden] // Parámetros para nombre, descripción y orden
      ); // Cierra la consulta de categoría
      categoryIds[rows[0].nombre] = rows[0].id; // Guarda id para enlazar productos //
    } // Cierra el recorrido de categorías

    // Platos típicos con precio en soles //
    // Define los platos con categoría, descripción, precio y destacado.
    const products = [
      ['Entradas', 'Solterito arequipeño', 'Habas, queso, choclo y aceitunas', 18.0, true], // Entrada destacada a 18 soles
      ['Entradas', 'Ocopa arequipeña', 'Papa bañada en crema de huacatay', 16.0, true], // Entrada destacada a 16 soles
      ['Entradas', 'Chupe de camarones (entrada)', 'Porción pequeña del clásico', 22.0, false], // Entrada no destacada a 22 soles
      ['Platos de fondo', 'Rocoto relleno', 'Relleno de carne con queso gratinado', 32.0, true], // Fondo destacado a 32 soles
      ['Platos de fondo', 'Adobo arequipeño', 'Cerdo marinado en chicha de jora', 30.0, true], // Fondo destacado a 30 soles
      ['Platos de fondo', 'Chupe de camarones', 'El rey de la picantería', 45.0, true], // Fondo destacado a 45 soles
      ['Platos de fondo', 'Escribano', 'Tripas con rocoto y papas', 28.0, false], // Fondo no destacado a 28 soles
      ['Guisos', 'Locro de pecho', 'Carne y zapallo a fuego lento', 26.0, false], // Guiso no destacado a 26 soles
      ['Guisos', 'Cauche de queso', 'Queso fresco en salsa criolla', 24.0, false], // Guiso no destacado a 24 soles
      ['Bebidas', 'Chicha de jora', 'Vaso tradicional', 8.0, false], // Bebida no destacada a 8 soles
      ['Bebidas', 'Emoliente', 'Clásico caliente', 6.0, false], // Bebida no destacada a 6 soles
      ['Bebidas', 'Inca Kola 500ml', 'Gaseosa personal', 5.0, false], // Bebida no destacada a 5 soles
      ['Postres', 'Queso helado', 'Postre emblemático de Arequipa', 12.0, true], // Postre destacado a 12 soles
      ['Postres', 'Buñuelos con miel', 'Crujientes y dulces', 10.0, false], // Postre no destacado a 10 soles
    ]; // Cierra el arreglo de platos

    // Recorre cada plato y lo inserta si aún no existe.
    for (const [cat, nombre, descripcion, precio, destacado] of products) {
      // Ejecuta la inserción condicional del plato.
      await client.query(
         // Bloque SQL: inserta el plato solo si no existe otro con el mismo nombre; los marcadores usan uuid, varchar, text, numeric y boolean.
         `INSERT INTO products (category_id, nombre, descripcion, precio, destacado)
          SELECT $1::uuid, $2::varchar, $3::text, $4::numeric, $5::boolean
          WHERE NOT EXISTS (SELECT 1 FROM products WHERE nombre = $2::varchar)`,
        [categoryIds[cat], nombre, descripcion, precio, destacado] // Pasa id de categoría, nombre, descripción, precio y destacado
      ); // Cierra la consulta de producto
    } // Cierra el recorrido de platos

    // 12 mesas en salón, terraza y privado //
    // Recorre del 1 al 12 para crear las mesas del local.
    for (let i = 1; i <= 12; i++) {
      const zona = i <= 6 ? 'Salón' : i <= 10 ? 'Terraza' : 'Privado'; // Asigna zona según el número de mesa
      // Ejecuta la inserción de cada mesa.
      await client.query(
        // Bloque SQL: inserta numero, capacidad, zona y estado libre; si el número ya existe, no hace nada.
        `INSERT INTO dining_tables (numero, capacidad, zona, estado)
         VALUES ($1, $2, $3, 'libre')
         ON CONFLICT (numero) DO NOTHING`,
        [i, i <= 4 ? 2 : i <= 8 ? 4 : 6, zona] // Capacidad 2, 4 o 6 según el número
      ); // Cierra la consulta de mesa
    } // Cierra el recorrido de mesas

    // Reseñas de ejemplo de clientes //
    // Inserta reseñas de ejemplo solo si la tabla aún está vacía.
    await client.query(
      // Bloque SQL: cuatro reseñas de ejemplo; la cláusula WHERE evita repetirlas si ya hay registros.
      `INSERT INTO reviews (cliente_nombre, calificacion, comentario)
       SELECT * FROM (VALUES
         ('María Quispe', 5, 'El rocoto relleno está espectacular, como en casa.'),
         ('Carlos Delgado', 4, 'Buena atención y porciones generosas.'),
         ('Ana Torres', 5, 'El chupe de camarones vale cada sol.'),
         ('Luis Paredes', 3, 'Todo rico, aunque un poco de espera en hora punta.')
       ) AS v(cliente_nombre, calificacion, comentario)
       WHERE NOT EXISTS (SELECT 1 FROM reviews LIMIT 1)`
    ); // Cierra la consulta de reseñas

    await client.query('COMMIT'); // Confirma la transacción al terminar la carga
    console.log('Seed completado. Usuarios demo (clave: admin123):'); // Muestra el éxito y la clave compartida
    users.forEach(([nombre, email, rol]) => console.log(`  - ${rol}: ${email}`)); // Lista por consola el correo de cada rol
  // Captura errores para revertir la transacción antes de propagarlos.
  } catch (err) {
    await client.query('ROLLBACK'); // Revierte si algo falla //
    throw err; // Propaga el error después de revertir
  // Libera la conexión siempre, incluso cuando hubo error.
  } finally {
    client.release(); // Devuelve la conexión al pool
    await pool.end(); // Cierra el pool al terminar el seed
  } // Cierra el bloque finally
} // Cierra la función seed

// Ejecuta el seed y maneja fallos a nivel de proceso.
seed().catch((err) => {
  console.error('Error en seed:', err.message); // Muestra el motivo del fallo en consola
  process.exit(1); // Termina con código de error si el seed falló
}); // Cierra el manejo de errores de la promesa
