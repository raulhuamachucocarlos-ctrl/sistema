// Permisos y etiquetas por rol del personal //
export const ROLE_LABELS = { // nombres legibles de cada rol
  admin: 'Administrador', // etiqueta del administrador
  cocina: 'Cocina', // etiqueta del personal de cocina
  mozo: 'Mozo', // etiqueta del mozo
  cajero: 'Cajero', // etiqueta del cajero
  gestor_menu: 'Gestor de menú', // etiqueta del gestor de menú
}; // cierra las etiquetas de roles

// Rutas del menú lateral según rol (admin ve todo) //
export const NAV_BY_ROLE = { // relaciona cada rol con sus claves de menú
  admin: [ // el administrador ve todas las secciones
    'dashboard', // acceso al panel principal
    'cocina', // acceso a cocina
    'mozo', // acceso a mozo
    'caja', // acceso a caja
    'productos', // acceso a productos
    'reseñas', // acceso a reseñas
    'mesas', // acceso a mesas
    'mesasQr', // acceso a mesas y QR
    'cierre', // acceso al cierre de caja
  ], // cierra la lista del administrador
  cocina: ['dashboard', 'cocina'], // cocina ve panel y cocina
  mozo: ['dashboard', 'mozo', 'mesas'], // mozo ve panel, mozo y mesas
  cajero: ['dashboard', 'caja', 'cierre'], // cajero ve panel, caja y cierre
  gestor_menu: ['dashboard', 'productos', 'reseñas'], // gestor ve panel, productos y reseñas
}; // cierra el mapa de navegación por rol

// Items de navegación con ruta e icono (clave) //
export const NAV_ITEMS = [ // define los enlaces del menú lateral
  { key: 'dashboard', to: '/', label: 'Panel principal' }, // enlace al inicio
  { key: 'cocina', to: '/cocina', label: 'Cocina' }, // enlace a cocina
  { key: 'mozo', to: '/mozo', label: 'Mozo' }, // enlace a mozo
  { key: 'caja', to: '/caja', label: 'Caja' }, // enlace a caja
  { key: 'productos', to: '/productos', label: 'Productos y menú' }, // enlace a productos
  { key: 'reseñas', to: '/resenas', label: 'Reseñas' }, // enlace a reseñas
  { key: 'mesas', to: '/mesas', label: 'Mesas' }, // enlace a mesas
  { key: 'mesasQr', to: '/mesas-qr', label: 'Mesas y QR' }, // enlace a mesas y QR
  { key: 'cierre', to: '/cierre-caja', label: 'Cierre de caja' }, // enlace al cierre
]; // cierra la lista de enlaces

// Formatea soles peruanos //
export function money(value) { // convierte un número a texto de soles
  // devuelve el valor con prefijo S/ y dos decimales
  return `S/ ${Number(value || 0).toFixed(2)}`;
} // cierra money

// Etiquetas legibles de estados de pedido //
export const ORDER_STATUS_LABEL = { // traduce los estados internos a texto
  pendiente: 'Pendiente', // estado inicial del pedido
  pagado: 'Pagado', // pedido ya cancelado
  en_cocina: 'En cocina', // pedido en preparación
  listo: 'Listo', // pedido preparado
  entregado: 'Entregado', // pedido entregado al cliente
  cancelado: 'Cancelado', // pedido anulado
}; // cierra las etiquetas de estado
