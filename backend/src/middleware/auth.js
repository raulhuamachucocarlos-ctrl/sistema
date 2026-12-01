// Middleware de autenticación y autorización JWT //
const jwt = require('jsonwebtoken'); // Carga la librería para verificar tokens JWT //

// Verifica el token Bearer del header Authorization //
// Define el middleware que valida la identidad del solicitante //
function authenticate(req, res, next) {
  const header = req.headers.authorization; // Lee la cabecera Authorization de la petición //
  // Comprueba que exista y use el esquema Bearer //
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token requerido' }); // Responde 401 si falta el token //
  } // Cierra la validación de la cabecera //

  // Valida la firma del token y delega el control //
  try {
    const token = header.slice(7); // Quita el prefijo "Bearer " //
    // Decodifica y valida el JWT; deja el payload en req.user //
    req.user = jwt.verify(token, process.env.JWT_SECRET); // Guarda el payload verificado en la petición //
    next(); // Continúa con el siguiente middleware o ruta //
  // Captura tokens inválidos, expirados o sin secreto //
  } catch {
    return res.status(401).json({ message: 'Token inválido o expirado' }); // Responde 401 con el motivo //
  } // Cierra el bloque de verificación del token //
} // Cierra authenticate //

// Restringe la ruta a uno o más roles (admin siempre pasa) //
// Devuelve un middleware que comprueba los roles permitidos //
function authorize(...roles) {
  // Crea el middleware con cierre sobre roles //
  return (req, res, next) => {
    // Exige que la petición ya esté autenticada //
    if (!req.user) {
      return res.status(401).json({ message: 'No autenticado' }); // Responde 401 si no hay usuario //
    } // Cierra la comprobación de autenticación //
    // Si hay roles definidos y el usuario no es admin ni está en la lista, deniega //
    // Compara el rol con la lista permitida //
    if (roles.length && !roles.includes(req.user.rol) && req.user.rol !== 'admin') {
      return res.status(403).json({ message: 'No tienes permiso para esta acción' }); // Responde 403 sin permiso //
    } // Cierra la comprobación de roles //
    next(); // Permite continuar cuando el rol es válido //
  }; // Cierra el middleware devuelto //
} // Cierra authorize //

module.exports = { authenticate, authorize }; // Exporta ambos middlewares para las rutas //
