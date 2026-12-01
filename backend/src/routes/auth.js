// Rutas de autenticación: login y perfil actual //
const express = require('express'); // Importa Express para definir las rutas HTTP
const bcrypt = require('bcryptjs'); // Importa bcryptjs para comparar contraseñas cifradas
const jwt = require('jsonwebtoken'); // Importa jsonwebtoken para firmar los tokens de acceso
const pool = require('../db/pool'); // Importa el pool de conexiones a la base de datos
const { authenticate } = require('../middleware/auth'); // Importa el middleware que valida el token en rutas protegidas

const router = express.Router(); // Crea el enrutador que agrupa los endpoints de autenticación

// POST /api/auth/login — valida credenciales y devuelve JWT //
// Define el endpoint POST /login que valida credenciales y responde con un JWT
router.post('/login', async (req, res) => {
  // Inicia el bloque que captura errores durante el inicio de sesión
  try {
    const { email, password } = req.body; // Extrae email y contraseña del cuerpo de la petición
    // Comprueba que ambos campos obligatorios estén presentes
    if (!email || !password) {
      return res.status(400).json({ message: 'Email y contraseña requeridos' }); // Responde 400 si falta algún campo
    } // Cierra la comprobación de campos obligatorios

    // Busca usuario por email //
    // Consulta el usuario por email y guarda las filas devueltas en rows
    const { rows } = await pool.query(
      'SELECT id, nombre, email, password_hash, rol, activo FROM users WHERE email = $1', // Selecciona los campos usando $1 para el email
      [email.toLowerCase().trim()] // Normaliza el email a minúsculas y sin espacios
    ); // Cierra la consulta a la base de datos

    const user = rows[0]; // Toma la primera fila como usuario encontrado
    // Rechaza el acceso si no existe el usuario o está inactivo
    if (!user || !user.activo) {
      return res.status(401).json({ message: 'Credenciales inválidas' }); // Oculta si el usuario falta o está inactivo
    } // Cierra la validación de usuario activo

    // Compara la contraseña con el hash guardado //
    const ok = await bcrypt.compare(password, user.password_hash); // Compara la clave recibida con el hash almacenado
    // Comprueba si la contraseña coincide con el hash
    if (!ok) {
      return res.status(401).json({ message: 'Credenciales inválidas' }); // Devuelve 401 si la contraseña es incorrecta
    } // Cierra la validación de contraseña

    // Firma el token con id, email, rol y nombre //
    // Genera el JWT con los datos del usuario y su tiempo de expiración
    const token = jwt.sign(
      { id: user.id, email: user.email, rol: user.rol, nombre: user.nombre }, // Incluye los datos del usuario en el payload
      process.env.JWT_SECRET, // Usa la clave secreta definida en el entorno
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' } // Aplica la caducidad configurada o 12 horas
    ); // Cierra la firma del token

    // Envía la respuesta con el token y los datos públicos del usuario
    res.json({
      token, // Incluye el JWT generado en la respuesta
      user: { id: user.id, nombre: user.nombre, email: user.email, rol: user.rol }, // Devuelve solo campos públicos
    }); // Cierra el objeto y el envío de la respuesta JSON
  // Captura cualquier error ocurrido durante el inicio de sesión
  } catch (err) {
    console.error(err); // Registra el error en consola para depuración
    res.status(500).json({ message: 'Error al iniciar sesión' }); // Responde 500 con mensaje genérico
  } // Cierra el bloque catch del login
}); // Cierra la ruta POST /login

// GET /api/auth/me — perfil del usuario autenticado //
// Define GET /me protegido por el middleware de autenticación
router.get('/me', authenticate, async (req, res) => {
  // Inicia el manejo de errores de la consulta del perfil
  try {
    // Busca el usuario identificado por req.user.id en la base de datos
    const { rows } = await pool.query(
      'SELECT id, nombre, email, rol, activo, created_at FROM users WHERE id = $1', // Selecciona los datos usando el id parametrizado
      [req.user.id] // Usa el id inyectado por el middleware de autenticación
    ); // Cierra la consulta del perfil
    if (!rows[0]) return res.status(404).json({ message: 'Usuario no encontrado' }); // Avisa si el token apunta a un usuario inexistente
    res.json(rows[0]); // Devuelve los datos del usuario encontrado
  // Captura errores al obtener el perfil
  } catch (err) {
    res.status(500).json({ message: 'Error al obtener perfil' }); // Responde 500 si falla la consulta
  } // Cierra el bloque catch de /me
}); // Cierra la ruta GET /me

module.exports = router; // Exporta el enrutador para registrarlo en la aplicación
