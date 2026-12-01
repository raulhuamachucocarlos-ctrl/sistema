// Configuración de Socket.IO para notificaciones en tiempo real //
let io = null; // Instancia compartida del servidor de sockets //
const jwt = require('jsonwebtoken'); // Carga JWT para validar tokens de conexión //
const ALLOWED_ROLES = new Set(['admin', 'cocina', 'mozo', 'cajero', 'gestor_menu']); // Roles con acceso al socket //
// Extrae la fábrica y el error tipado del módulo de pedidos de la tienda //
const {
  createStorefrontOrders, // Fábrica del servicio de pedidos //
  StorefrontError, // Clase de error para fallos de la tienda //
} = require('./services/storefrontOrders'); // Carga el servicio de pedidos de la tienda //
const { hashOpaqueToken } = require('./utils/storefrontTokens'); // Carga el hash de tokens opacos //
const storefrontOrders = createStorefrontOrders(); // Crea una instancia del servicio de pedidos //

// Inicializa Socket.IO sobre el servidor HTTP de Express //
// Configura el servidor de sockets cuando se llama desde server.js //
function initSocket(server, corsOrigin) {
  const { Server } = require('socket.io'); // Obtiene la clase Server de Socket.IO //
  // Crea el servidor de sockets con el HTTP compartido y CORS restringido //
  io = new Server(server, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }, // Permite solo los orígenes y métodos indicados //
  }); // Cierra la configuración del servidor Socket.IO //

  // Registra el middleware que autentica cada conexión //
  io.use(async (socket, next) => {
    const auth = socket.handshake.auth || {}; // Lee los datos de autenticación del handshake //
    const token = auth.token; // Extrae el token JWT si fue enviado //

    // Comprueba si el cliente presentó un token JWT //
    if (typeof token === 'string') {
      // Exige la clave secreta antes de verificar el token //
      if (!process.env.JWT_SECRET) {
        return next(new Error('No autenticado')); // Rechaza la conexión sin secreto configurado //
      } // Cierra la validación del secreto //

      // Intenta verificar el token y asignar el usuario al socket //
      try {
        const user = jwt.verify(token, process.env.JWT_SECRET); // Valida firma y vigencia del JWT //
        // Comprueba identidad y rol permitido //
        if (!user.id || !ALLOWED_ROLES.has(user.rol)) {
          return next(new Error('No autorizado')); // Rechaza roles sin acceso al socket //
        } // Cierra la comprobación de rol //
        socket.data.user = { id: user.id, rol: user.rol }; // Guarda la identidad en el socket //
        return next(); // Acepta la conexión autenticada //
      // Captura tokens inválidos o expirados //
      } catch {
        return next(new Error('Token inválido o expirado')); // Informa el motivo del rechazo //
      } // Cierra el bloque de verificación del token //
    } // Cierra la rama de autenticación por JWT //

    // Comprueba si el cliente presentó un código de seguimiento //
    if (typeof auth.trackingCode === 'string') {
      // Valida que el código corresponda a un pedido real //
      try {
        await storefrontOrders.findTrackedOrder(auth.trackingCode); // Confirma que el código existe //
        socket.data.trackingCode = auth.trackingCode; // Guarda el código en el socket //
        socket.data.trackingRoom = `storefront:tracking:${hashOpaqueToken(auth.trackingCode)}`; // Deriva la sala privada desde el hash //
        return next(); // Acepta la conexión de seguimiento //
      // Captura errores al buscar el pedido //
      } catch (error) {
        // Detecta errores inesperados de la tienda //
        if (!(error instanceof StorefrontError)) {
          console.error('Error al validar acceso Socket.IO de seguimiento:', error); // Registra el fallo técnico //
        } // Cierra el registro de errores inesperados //
        return next(new Error('No autorizado')); // Rechaza el código de seguimiento inválido //
      } // Cierra el bloque de validación del seguimiento //
    } // Cierra la rama de autenticación por trackingCode //

    return next(new Error('No autenticado')); // Rechaza conexiones sin credenciales válidas //
  }); // Cierra el middleware de autenticación de Socket.IO //

  // Cada cliente se une a salas por rol y/o usuario //
  // Maneja cada nueva conexión ya autenticada //
  io.on('connection', async (socket) => {
    // Atiende primero a los clientes de seguimiento de la tienda //
    if (socket.data.trackingRoom) {
      await socket.join(socket.data.trackingRoom); // Une al cliente a su sala de seguimiento //
      // Recupera el pedido para enviar el estado inicial //
      try {
        const order = await storefrontOrders.findTrackedOrder(socket.data.trackingCode); // Busca el pedido seguido //
        // Prepara el evento con el estado y la fecha de actualización //
        socket.emit('storefront:order-status', {
          estado: order.estado, // Estado actual del pedido //
          updated_at: order.updated_at, // Fecha de la última actualización //
        }); // Cierra el objeto y el evento emitido //
      // Captura fallos al consultar el pedido //
      } catch (error) {
        console.error('Error al enviar el estado inicial del pedido:', error); // Registra el error en consola //
        socket.disconnect(true); // Cierra la conexión problemática //
      } // Cierra el bloque de envío del estado inicial //
      return; // Termina el manejo del cliente de seguimiento //
    } // Cierra la rama de seguimiento //

    const { id, rol } = socket.data.user; // Extrae identificador y rol del usuario autenticado //
    socket.join(`rol:${rol}`); // Une al socket a la sala de su rol //
    socket.join(`user:${id}`); // Une al socket a la sala de su usuario //
    socket.join('staff'); // Une al socket a la sala general del personal //
  }); // Cierra el manejador de conexión //

  return io; // Devuelve la instancia inicializada //
} // Cierra initSocket //

// Obtiene la instancia ya inicializada //
function getIO() {
  if (!io) throw new Error('Socket.IO no inicializado'); // Evita usar el socket antes de iniciarlo //
  return io; // Devuelve la instancia compartida //
} // Cierra getIO //

// Emite un evento solo a un rol (ej. cocina) //
function emitToRole(rol, event, payload) {
  getIO().to(`rol:${rol}`).emit(event, payload); // Envía el evento a la sala del rol indicado //
} // Cierra emitToRole //

// Emite un evento a todo el personal conectado //
function emitToStaff(event, payload) {
  getIO().to('staff').emit(event, payload); // Envía el evento a la sala del personal //
} // Cierra emitToStaff //

// Emite una actualización al personal excepto al rol que aún no debe recibirla.
function emitToStaffExceptRole(rol, event, payload) {
  getIO().to('staff').except(`rol:${rol}`).emit(event, payload); // Excluye al rol indicado del envío //
} // Cierra emitToStaffExceptRole //

// Envía un evento a la sala de seguimiento asociada al hash del código //
function emitToOrderTracking(trackingCodeHash, event, payload) {
  // Valida que sea un hash SHA-256 hexadecimal //
  if (!/^[a-f0-9]{64}$/i.test(trackingCodeHash || '')) {
    throw new Error('Hash de seguimiento no válido para Socket.IO'); // Rechaza hashes mal formados //
  } // Cierra la validación del hash //
  getIO().to(`storefront:tracking:${trackingCodeHash}`).emit(event, payload); // Emite al pedido seguido //
} // Cierra emitToOrderTracking //

// Exporta las funciones para usarlas desde otras rutas //
module.exports = {
  initSocket, // Expone la inicialización del servidor de sockets //
  getIO, // Expone el acceso a la instancia compartida //
  emitToRole, // Expone el envío por rol //
  emitToStaff, // Expone el envío a todo el personal //
  emitToStaffExceptRole, // Expone el envío excluyendo un rol //
  emitToOrderTracking, // Expone el envío al seguimiento de pedidos //
}; // Cierra el objeto de exportaciones //
