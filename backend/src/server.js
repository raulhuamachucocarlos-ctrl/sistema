// Servidor principal Menu4D · Picantería Sabor Arequipeño //
const path = require('path'); // Carga utilidades para resolver rutas del sistema de archivos //
const fs = require('fs'); // Carga el módulo de sistema de archivos para crear directorios //
const http = require('http'); // Carga HTTP para crear el servidor base //
const express = require('express'); // Carga Express para definir la API //
const cors = require('cors'); // Carga CORS para autorizar orígenes web //
require('dotenv').config(); // Lee las variables de entorno del archivo .env //

const { initSocket } = require('./socket'); // Importa la inicialización de Socket.IO //

// Rutas del API administrativo //
const authRoutes = require('./routes/auth'); // Importa las rutas de autenticación //
const usersRoutes = require('./routes/users'); // Importa las rutas de usuarios //
const productsRoutes = require('./routes/products'); // Importa las rutas de productos //
const tablesRoutes = require('./routes/tables'); // Importa las rutas de mesas //
const ordersRoutes = require('./routes/orders'); // Importa las rutas de pedidos //
const paymentsRoutes = require('./routes/payments'); // Importa las rutas de pagos //
const cashRoutes = require('./routes/cash'); // Importa las rutas de caja //
const reviewsRoutes = require('./routes/reviews'); // Importa las rutas de reseñas //
const reportsRoutes = require('./routes/reports'); // Importa las rutas de reportes //
const dashboardRoutes = require('./routes/dashboard'); // Importa las rutas del panel //
const notificationsRoutes = require('./routes/notifications'); // Importa las rutas de notificaciones //
const storefrontRoutes = require('./routes/storefront'); // Importa las rutas de la tienda web //

const app = express(); // Crea la aplicación Express //
const server = http.createServer(app); // HTTP para compartir con Socket.IO //
// Define los orígenes autorizados para las peticiones CORS //
const allowedOrigins = [
  // Elimina duplicados usando un Set //
  ...new Set(
    // Reúne el cliente administrativo y las tiendas configuradas //
    [
      process.env.CLIENT_URL || 'http://localhost:5173', // Usa el cliente local si no hay variable //
      ...(process.env.STOREFRONT_URL || '') // Toma las URLs de tienda o una cadena vacía //
        .split(',') // Separa la lista de URLs por comas //
        .map((origin) => origin.trim()) // Quita espacios alrededor de cada URL //
        .filter(Boolean), // Descarta las entradas vacías //
    ], // Cierra el arreglo con los orígenes candidatos //
  ), // Cierra el Set y lo expande en allowedOrigins //
] // Cierra la lista definitiva de orígenes permitidos //

// Crea carpeta de uploads si no existe //
const uploadDir = path.join(__dirname, '../uploads'); // Calcula la ruta absoluta de uploads //
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true }); // Crea la carpeta con sus padres si falta //

// Middlewares globales //
app.use(cors({ origin: allowedOrigins })); // Habilita CORS solo para los orígenes permitidos //
app.use(express.json()); // Parsea automáticamente el cuerpo JSON //
app.use(express.urlencoded({ extended: true })); // Parsea formularios URL codificados //
app.use('/uploads', express.static(uploadDir)); // Sirve fotografías de platos //

// Montaje de rutas bajo /api //
app.use('/api/auth', authRoutes); // Monta autenticación en /api/auth //
app.use('/api/users', usersRoutes); // Monta usuarios en /api/users //
app.use('/api/products', productsRoutes); // Monta productos en /api/products //
app.use('/api/tables', tablesRoutes); // Monta mesas en /api/tables //
app.use('/api/orders', ordersRoutes); // Monta pedidos en /api/orders //
app.use('/api/payments', paymentsRoutes); // Monta pagos en /api/payments //
app.use('/api/cash', cashRoutes); // Monta caja en /api/cash //
app.use('/api/reviews', reviewsRoutes); // Monta reseñas en /api/reviews //
app.use('/api/reports', reportsRoutes); // Monta reportes en /api/reports //
app.use('/api/dashboard', dashboardRoutes); // Monta el panel en /api/dashboard //
app.use('/api/notifications', notificationsRoutes); // Monta notificaciones en /api/notifications //
app.use('/api/storefront', storefrontRoutes); // Monta la tienda en /api/storefront //

// Healthcheck simple //
// Registra la ruta que confirma que la API está viva //
app.get('/api/health', (_req, res) => {
  // Devuelve un objeto con datos básicos del sistema //
  res.json({
    ok: true, // Indica que el servicio responde correctamente //
    sistema: 'Menu4D', // Identifica el nombre del sistema //
    local: 'Picantería Sabor Arequipeño', // Identifica el local atendido //
    eslogan: 'Tradición, sabor y cultura arequipeña', // Devuelve el eslogan del negocio //
  }); // Cierra el objeto y la respuesta JSON //
}); // Cierra el manejador de /api/health //

// Manejo de errores no capturados en rutas //
// Registra un middleware de errores con cuatro argumentos //
app.use((err, _req, res, _next) => {
  console.error(err); // Imprime el error en los logs del servidor //
  res.status(500).json({ message: 'Error interno del servidor' }); // Responde 500 sin exponer detalles //
}); // Cierra el middleware de errores globales //

// Inicializa Socket.IO y arranca el puerto //
const PORT = process.env.PORT || 4000; // Toma el puerto configurado o el 4000 //
initSocket(server, allowedOrigins); // Adjunta Socket.IO al servidor HTTP //

// Arranca el servidor y avisa por consola cuando está listo //
server.listen(PORT, () => {
  console.log(`Menu4D API escuchando en http://localhost:${PORT}`); // Muestra la URL local de la API //
}); // Cierra la escucha del servidor //
