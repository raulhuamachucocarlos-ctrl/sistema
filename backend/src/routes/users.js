// CRUD de usuarios y empleados (solo administrador) //
const express = require('express'); // Importa Express para declarar las rutas
const bcrypt = require('bcryptjs'); // Importa bcryptjs para cifrar contraseñas
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos
const { authenticate, authorize } = require('../middleware/auth'); // Importa autenticación y control de roles

const router = express.Router(); // Crea el enrutador de usuarios
// Roles válidos del sistema Menu4D //
const ROLES = ['admin', 'cocina', 'mozo', 'cajero', 'gestor_menu']; // Lista blanca de roles asignables

// Aplica autenticación a todas las rutas del enrutador
router.use(authenticate); // Todas las rutas requieren sesión //

// Lista todos los usuarios //
// Define GET / restringido al rol administrador
router.get('/', authorize('admin'), async (_req, res) => {
  // Inicia el manejo de errores del listado
  try {
    // Consulta los campos públicos de users y los ordena por created_at descendente
    const { rows } = await pool.query(
      `SELECT id, nombre, email, rol, activo, created_at
       FROM users ORDER BY created_at DESC`
    ); // Cierra la consulta de listado
    res.json(rows); // Devuelve la lista de usuarios como JSON
  // Captura errores al listar usuarios
  } catch (err) {
    res.status(500).json({ message: 'Error al listar usuarios' }); // Responde 500 si falla la consulta
  } // Cierra el bloque catch del listado
}); // Cierra la ruta GET /

// Crea una cuenta de empleado con rol //
// Define POST / para dar de alta empleados, solo administradores
router.post('/', authorize('admin'), async (req, res) => {
  // Inicia el manejo de errores de la creación
  try {
    const { nombre, email, password, rol } = req.body; // Extrae los datos del nuevo usuario del body
    // Comprueba que ninguno de los campos obligatorios falte
    if (!nombre || !email || !password || !rol) {
      return res.status(400).json({ message: 'Datos incompletos' }); // Responde 400 si hay datos incompletos
    } // Cierra la validación de datos obligatorios
    // Verifica que el rol solicitado esté permitido
    if (!ROLES.includes(rol)) {
      return res.status(400).json({ message: 'Rol inválido' }); // Responde 400 si el rol no está en la lista
    } // Cierra la validación de rol

    // Cifra la contraseña con 10 rondas antes de guardarla
    const hash = await bcrypt.hash(password, 10); // Hash seguro de la clave //
    // Inserta el usuario y devuelve sus datos públicos, incluido el RETURNING
    const { rows } = await pool.query(
      `INSERT INTO users (nombre, email, password_hash, rol)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nombre, email, rol, activo, created_at`,
      [nombre, email.toLowerCase().trim(), hash, rol] // Pasa nombre, email normalizado, hash y rol
    ); // Cierra la consulta de inserción
    res.status(201).json(rows[0]); // Responde 201 con el usuario recién creado
  // Captura errores durante la creación del usuario
  } catch (err) {
    // Detecta la violación de restricción única por email repetido
    if (err.code === '23505') {
      return res.status(409).json({ message: 'El email ya está registrado' }); // Devuelve 409 si el email ya existe
    } // Cierra la detección de email duplicado
    res.status(500).json({ message: 'Error al crear usuario' }); // Responde 500 ante otros errores
  } // Cierra el bloque catch de la creación
}); // Cierra la ruta POST /

// Actualiza datos, rol, estado o contraseña //
// Define PUT /:id para modificar un usuario, solo administradores
router.put('/:id', authorize('admin'), async (req, res) => {
  // Inicia el manejo de errores de la actualización
  try {
    const { nombre, email, rol, activo, password } = req.body; // Extrae los campos editables del body
    const fields = []; // Prepara la lista de columnas que se actualizarán
    const values = []; // Prepara los valores correspondientes a esas columnas
    let i = 1; // Contador para numerar los marcadores $1, $2, ...

    // Construye el UPDATE solo con campos enviados //
    if (nombre !== undefined) { fields.push(`nombre = $${i++}`); values.push(nombre); } // Agrega nombre si viene en el body
    if (email !== undefined) { fields.push(`email = $${i++}`); values.push(email.toLowerCase().trim()); } // Agrega email normalizado
    // Valida el rol antes de incluirlo en la actualización
    if (rol !== undefined) {
      if (!ROLES.includes(rol)) return res.status(400).json({ message: 'Rol inválido' }); // Rechaza roles no permitidos
      fields.push(`rol = $${i++}`); values.push(rol); // Agrega el rol validado al UPDATE
    } // Cierra la validación y carga de rol
    if (activo !== undefined) { fields.push(`activo = $${i++}`); values.push(activo); } // Agrega el estado activo/inactivo
    // Cifra la contraseña nueva solo si se envió
    if (password) {
      const hash = await bcrypt.hash(password, 10); // Genera el hash con 10 rondas
      fields.push(`password_hash = $${i++}`); // Añade la columna del hash al UPDATE
      values.push(hash); // Añade el hash a los valores
    } // Cierra la actualización de contraseña

    if (!fields.length) return res.status(400).json({ message: 'Sin cambios' }); // Responde 400 si no hay nada que actualizar

    fields.push('updated_at = NOW()'); // Registra la fecha de modificación
    values.push(req.params.id); // Añade el id de la ruta como último parámetro

    // Ejecuta el UPDATE dinámico por id y devuelve el usuario actualizado con RETURNING
    const { rows } = await pool.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${i}
       RETURNING id, nombre, email, rol, activo, created_at`,
      values // Envía los valores en el orden de los marcadores
    ); // Cierra la consulta de actualización
    if (!rows[0]) return res.status(404).json({ message: 'Usuario no encontrado' }); // Avisa si el id no existe
    res.json(rows[0]); // Devuelve el usuario actualizado
  // Captura errores durante la actualización
  } catch (err) {
    res.status(500).json({ message: 'Error al actualizar usuario' }); // Responde 500 si falla el UPDATE
  } // Cierra el bloque catch de la actualización
}); // Cierra la ruta PUT /:id

module.exports = router; // Exporta el enrutador para registrarlo en la aplicación
