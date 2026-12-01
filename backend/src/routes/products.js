// Gestión de productos, categorías y fotografías del menú //
const express = require('express'); // Importa Express para definir las rutas
const path = require('path'); // Importa path para resolver rutas de archivos
const multer = require('multer'); // Importa multer para recibir archivos subidos
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos
const { authenticate, authorize } = require('../middleware/auth'); // Importa autenticación y control de roles

const router = express.Router(); // Crea el enrutador de productos y categorías

// Configuración de subida de imágenes a /uploads //
// Configura multer para guardar las imágenes en disco
const storage = multer.diskStorage({
  destination: path.join(__dirname, '../../uploads'), // Apunta a la carpeta uploads del proyecto
  // Genera un nombre único para cada archivo subido
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`; // Combina timestamp y aleatorio
    cb(null, `${unique}${path.extname(file.originalname)}`); // Conserva la extensión original y confirma el nombre
  }, // Cierra la función que genera el nombre del archivo
}); // Cierra la configuración de almacenamiento en disco
// Crea el middleware de subida con el almacenamiento anterior y límite de 5 MB
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } }); // Máx 5 MB //

// Lista categorías activas ordenadas //
// Define GET /categories accesible para cualquier usuario autenticado
router.get('/categories', authenticate, async (_req, res) => {
  // Inicia el manejo de errores del listado de categorías
  try {
    // Consulta solo categorías activas y las ordena por orden y nombre
    const { rows } = await pool.query(
      'SELECT * FROM categories WHERE activo = TRUE ORDER BY orden, nombre' // Filtra por activo y ordena los resultados
    ); // Cierra la consulta de categorías
    res.json(rows); // Devuelve las categorías como JSON
  // Captura errores al listar categorías
  } catch {
    res.status(500).json({ message: 'Error al listar categorías' }); // Responde 500 si falla la consulta
  } // Cierra el bloque catch de categorías
}); // Cierra la ruta GET /categories

// Crea una categoría nueva (admin / gestor de menú) //
// Define POST /categories restringido a administradores y gestores de menú
router.post('/categories', authenticate, authorize('admin', 'gestor_menu'), async (req, res) => {
  // Inicia el manejo de errores de la creación de categoría
  try {
    const { nombre, descripcion, orden = 0 } = req.body; // Extrae los datos y usa orden 0 por defecto
    // Inserta la categoría y devuelve el registro creado mediante RETURNING
    const { rows } = await pool.query(
      `INSERT INTO categories (nombre, descripcion, orden)
       VALUES ($1, $2, $3) RETURNING *`,
      [nombre, descripcion || null, orden] // Convierte descripción vacía en NULL y pasa el orden
    ); // Cierra la consulta de inserción
    res.status(201).json(rows[0]); // Responde 201 con la categoría creada
  // Captura errores durante la creación de categoría
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'Categoría duplicada' }); // Devuelve 409 si ya existe
    res.status(500).json({ message: 'Error al crear categoría' }); // Responde 500 ante otros errores
  } // Cierra el bloque catch de creación
}); // Cierra la ruta POST /categories

// Lista productos con filtro opcional por categoría o búsqueda //
// Define GET / con filtros opcionales para cualquier usuario autenticado
router.get('/', authenticate, async (req, res) => {
  // Inicia el manejo de errores del listado de productos
  try {
    const { category_id, q } = req.query; // Lee los filtros de categoría y búsqueda de la query
    const clauses = []; // Acumula las condiciones SQL dinámicas
    const values = []; // Acumula los valores de esas condiciones
    let i = 1; // Contador para numerar los marcadores $1, $2, ...

    // Añade el filtro por categoría si se indicó category_id
    if (category_id) {
      clauses.push(`p.category_id = $${i++}`); // Compara la categoría con el marcador actual
      values.push(category_id); // Guarda el valor de la categoría
    } // Cierra el filtro por categoría
    // Añade búsqueda por nombre o descripción si se indicó q
    if (q) {
      clauses.push(`(p.nombre ILIKE $${i} OR p.descripcion ILIKE $${i})`); // Busca coincidencias insensibles a mayúsculas
      values.push(`%${q}%`); // Envuelve el texto con comodines para ILIKE
      i++; // Avanza el contador porque el marcador se reutiliza dos veces
    } // Cierra el filtro de búsqueda

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''; // Compone WHERE solo si hay filtros
    // Ejecuta la consulta con el WHERE dinámico y ordena por categoría y nombre
    const { rows } = await pool.query(
      `SELECT p.*, c.nombre AS categoria
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       ${where}
       ORDER BY c.orden NULLS LAST, p.nombre`,
      values // Pasa los valores de los filtros en orden
    ); // Cierra la consulta de productos
    res.json(rows); // Devuelve los productos con el nombre de su categoría
  // Captura errores al listar productos
  } catch {
    res.status(500).json({ message: 'Error al listar productos' }); // Responde 500 si falla la consulta
  } // Cierra el bloque catch del listado
}); // Cierra la ruta GET /

// Registra un plato (con foto opcional) //
// Define POST / para crear productos, con roles admin o gestor de menú
router.post('/', authenticate, authorize('admin', 'gestor_menu'), upload.single('imagen'), async (req, res) => {
  // Inicia el manejo de errores de la creación de producto
  try {
    const { nombre, descripcion, precio, category_id, disponible = true, destacado = false } = req.body; // Extrae los datos con valores por defecto
    const imagen_url = req.file ? `/uploads/${req.file.filename}` : null; // Guarda la ruta pública de la imagen o NULL

    // Inserta el producto con todos sus atributos y devuelve el registro creado
    const { rows } = await pool.query(
      `INSERT INTO products (category_id, nombre, descripcion, precio, imagen_url, disponible, destacado)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      // Prepara los parámetros en el orden de los marcadores $1 a $7
      [
        category_id || null, // Usa NULL cuando no se indicó categoría
        nombre, // Nombre del plato
        descripcion || null, // Descripción vacía se guarda como NULL
        Number(precio), // Convierte el precio a número
        imagen_url, // Ruta pública de la imagen o NULL
        disponible === 'false' ? false : Boolean(disponible), // Interpreta 'false' como falso y el resto como booleano
        destacado === 'true' || destacado === true, // Marca como destacado solo si llega 'true' o true
      ] // Cierra el arreglo de parámetros
    ); // Cierra la consulta de inserción
    res.status(201).json(rows[0]); // Responde 201 con el producto creado
  // Captura errores durante la creación del producto
  } catch (err) {
    console.error(err); // Registra el error en consola para depuración
    res.status(500).json({ message: 'Error al crear producto' }); // Responde 500 si falla la inserción
  } // Cierra el bloque catch de creación
}); // Cierra la ruta POST /

// Edita un plato existente //
// Define PUT /:id para actualizar productos, con roles admin o gestor de menú
router.put('/:id', authenticate, authorize('admin', 'gestor_menu'), upload.single('imagen'), async (req, res) => {
  // Inicia el manejo de errores de la actualización
  try {
    const { nombre, descripcion, precio, category_id, disponible, destacado } = req.body; // Extrae los campos editables del body
    const fields = []; // Prepara la lista de columnas que se actualizarán
    const values = []; // Prepara los valores correspondientes
    let i = 1; // Contador para numerar los marcadores $1, $2, ...

    // Solo actualiza los campos que vienen en el body //
    if (nombre !== undefined) { fields.push(`nombre = $${i++}`); values.push(nombre); } // Agrega nombre si viene en el body
    if (descripcion !== undefined) { fields.push(`descripcion = $${i++}`); values.push(descripcion); } // Agrega descripción si viene
    if (precio !== undefined) { fields.push(`precio = $${i++}`); values.push(Number(precio)); } // Convierte el precio a número
    if (category_id !== undefined) { fields.push(`category_id = $${i++}`); values.push(category_id || null); } // Normaliza categoría vacía a NULL
    // Normaliza el campo disponible antes de guardarlo
    if (disponible !== undefined) {
      fields.push(`disponible = $${i++}`); // Agrega la columna disponible al UPDATE
      values.push(disponible === 'false' ? false : Boolean(disponible)); // Convierte 'false' en falso y el resto en booleano
    } // Cierra la actualización de disponible
    // Normaliza el campo destacado antes de guardarlo
    if (destacado !== undefined) {
      fields.push(`destacado = $${i++}`); // Agrega la columna destacado al UPDATE
      values.push(destacado === 'true' || destacado === true); // Solo 'true' o true activan el destacado
    } // Cierra la actualización de destacado
    // Reemplaza la imagen si se subió una nueva
    if (req.file) {
      fields.push(`imagen_url = $${i++}`); // Agrega la columna imagen_url al UPDATE
      values.push(`/uploads/${req.file.filename}`); // Guarda la ruta pública de la nueva imagen
    } // Cierra la actualización de imagen

    if (!fields.length) return res.status(400).json({ message: 'Sin cambios' }); // Responde 400 si no hay campos que actualizar
    fields.push('updated_at = NOW()'); // Registra la fecha de modificación
    values.push(req.params.id); // Añade el id de la ruta como último parámetro

    // Ejecuta el UPDATE dinámico por id y devuelve el producto actualizado
    const { rows } = await pool.query(
      `UPDATE products SET ${fields.join(', ')} WHERE id = $${i} RETURNING *`,
      values // Pasa los valores en el orden de los marcadores
    ); // Cierra la consulta de actualización
    if (!rows[0]) return res.status(404).json({ message: 'Producto no encontrado' }); // Avisa si el id no existe
    res.json(rows[0]); // Devuelve el producto actualizado
  // Captura errores durante la actualización
  } catch {
    res.status(500).json({ message: 'Error al actualizar producto' }); // Responde 500 si falla el UPDATE
  } // Cierra el bloque catch de actualización
}); // Cierra la ruta PUT /:id

// Elimina un producto del menú //
// Define DELETE /:id restringido a administradores y gestores de menú
router.delete('/:id', authenticate, authorize('admin', 'gestor_menu'), async (req, res) => {
  // Inicia el manejo de errores de la eliminación
  try {
    const { rowCount } = await pool.query('DELETE FROM products WHERE id = $1', [req.params.id]); // Borra el producto por id
    if (!rowCount) return res.status(404).json({ message: 'Producto no encontrado' }); // Avisa si no se borró ninguna fila
    res.json({ message: 'Producto eliminado' }); // Confirma la eliminación al cliente
  // Captura errores durante la eliminación
  } catch {
    res.status(500).json({ message: 'Error al eliminar producto' }); // Responde 500 si falla el DELETE
  } // Cierra el bloque catch de eliminación
}); // Cierra la ruta DELETE /:id

module.exports = router; // Exporta el enrutador para registrarlo en la aplicación
