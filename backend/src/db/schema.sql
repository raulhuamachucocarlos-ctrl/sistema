-- Menu4D · Picantería Sabor Arequipeño
-- Esquema PostgreSQL: usuarios, menú, mesas, pedidos, pagos, caja y reseñas --

CREATE EXTENSION IF NOT EXISTS "pgcrypto"; -- UUID aleatorios --

-- Roles del personal administrativo --
DO $$ BEGIN -- Inicia la creación del tipo enumerado de roles
  CREATE TYPE user_role AS ENUM ('admin', 'cocina', 'mozo', 'cajero', 'gestor_menu'); -- Define los roles válidos del personal
EXCEPTION WHEN duplicate_object THEN NULL; END $$; -- Si el tipo ya existe, ignora el error y cierra el bloque

-- Estados de mesa en salón --
DO $$ BEGIN -- Inicia la creación del tipo de estados de mesa
  CREATE TYPE table_status AS ENUM ('libre', 'ocupada', 'esperando'); -- Define los estados posibles de una mesa
EXCEPTION WHEN duplicate_object THEN NULL; END $$; -- Evita fallar si el tipo ya estaba creado

-- Flujo del pedido: pendiente → pagado → cocina → listo → entregado --
DO $$ BEGIN -- Inicia la creación del tipo de estados de pedido
  CREATE TYPE order_status AS ENUM ('pendiente', 'pagado', 'en_cocina', 'listo', 'entregado', 'cancelado'); -- Enumera todo el ciclo de vida del pedido
EXCEPTION WHEN duplicate_object THEN NULL; END $$; -- Termina el bloque sin error si el tipo ya existe

-- Métodos de pago admitidos en caja --
DO $$ BEGIN -- Inicia la creación del tipo de métodos de pago
  CREATE TYPE payment_method AS ENUM ('efectivo', 'yape', 'tarjeta', 'transferencia'); -- Define los medios de pago aceptados
EXCEPTION WHEN duplicate_object THEN NULL; END $$; -- Cierra el bloque tolerando duplicados

-- Tipo de comprobante --
DO $$ BEGIN -- Inicia la creación del tipo de comprobante
  CREATE TYPE document_type AS ENUM ('boleta', 'factura', 'nota'); -- Define los tipos de documento de venta
EXCEPTION WHEN duplicate_object THEN NULL; END $$; -- Ignora el error si el tipo ya existe

-- Empleados y cuentas con rol --
CREATE TABLE IF NOT EXISTS users ( -- Crea la tabla de usuarios del sistema
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID generado automáticamente
  nombre VARCHAR(120) NOT NULL, -- Nombre completo del usuario
  email VARCHAR(160) NOT NULL UNIQUE, -- Correo único usado para iniciar sesión
  password_hash TEXT NOT NULL, -- Hash de la contraseña, nunca la clave en texto plano
  rol user_role NOT NULL, -- Rol que determina los permisos del usuario
  activo BOOLEAN NOT NULL DEFAULT TRUE, -- Permite desactivar cuentas sin borrarlas
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha de creación del registro
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de última modificación
); -- Cierra la definición de la tabla users

-- Categorías del menú (entradas, fondos, etc.) --
CREATE TABLE IF NOT EXISTS categories ( -- Crea la tabla de categorías del menú
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID de la categoría
  nombre VARCHAR(100) NOT NULL UNIQUE, -- Nombre único de la categoría
  descripcion TEXT, -- Texto opcional que describe la categoría
  orden INT NOT NULL DEFAULT 0, -- Orden de presentación en el menú
  activo BOOLEAN NOT NULL DEFAULT TRUE, -- Indica si la categoría está visible
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de creación de la categoría
); -- Cierra la definición de la tabla categories

-- Platos: precio, foto y disponibilidad --
CREATE TABLE IF NOT EXISTS products ( -- Crea la tabla de productos del menú
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID del plato
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL, -- Categoría del plato; se deja nula si se borra la categoría
  nombre VARCHAR(160) NOT NULL, -- Nombre del plato
  descripcion TEXT, -- Descripción opcional del plato
  precio NUMERIC(10,2) NOT NULL CHECK (precio >= 0), -- Precio en soles, no negativo
  imagen_url TEXT, -- Ruta opcional de la foto del plato
  disponible BOOLEAN NOT NULL DEFAULT TRUE, -- Indica si el plato se puede pedir
  destacado BOOLEAN NOT NULL DEFAULT FALSE, -- Marca el plato como destacado
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha de alta del plato
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de última actualización del plato
); -- Cierra la definición de la tabla products

-- Mesas del local --
CREATE TABLE IF NOT EXISTS dining_tables ( -- Crea la tabla de mesas del local
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID de la mesa
  numero INT NOT NULL UNIQUE, -- Número visible único de la mesa
  capacidad INT NOT NULL DEFAULT 4, -- Cantidad máxima de comensales
  zona VARCHAR(60) DEFAULT 'Salón', -- Zona del local donde está la mesa
  estado table_status NOT NULL DEFAULT 'libre', -- Estado actual de ocupación
  qr_token_hash CHAR(64), -- Hash del token QR para buscar la mesa sin exponerlo
  qr_token_ciphertext BYTEA, -- Token QR cifrado almacenado de forma persistente
  qr_token_iv BYTEA, -- Vector de inicialización usado al cifrar el token
  qr_token_auth_tag BYTEA, -- Etiqueta de autenticación del cifrado
  CONSTRAINT dining_tables_qr_token_encryption_check CHECK ( -- Exige coherencia entre las columnas cifradas
    (qr_token_ciphertext IS NULL AND qr_token_iv IS NULL AND qr_token_auth_tag IS NULL) -- Caso sin QR: las tres columnas son nulas
    OR -- Segunda alternativa de la restricción
    (qr_token_ciphertext IS NOT NULL AND qr_token_iv IS NOT NULL AND qr_token_auth_tag IS NOT NULL) -- Con QR: las tres columnas deben estar presentes
  ), -- Cierra la restricción de cifrado
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de creación de la mesa
); -- Cierra la definición de la tabla dining_tables

CREATE UNIQUE INDEX IF NOT EXISTS dining_tables_qr_token_hash_unique -- Índice único sobre el hash del QR
  ON dining_tables (qr_token_hash) -- Se aplica a la columna de hash de la mesa
  WHERE qr_token_hash IS NOT NULL; -- Solo indexa mesas que tienen QR asignado

-- Cabecera de pedidos --
CREATE TABLE IF NOT EXISTS orders ( -- Crea la tabla con la cabecera de cada pedido
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID del pedido
  codigo VARCHAR(20) NOT NULL UNIQUE, -- Código corto único entregado al cliente
  table_id UUID REFERENCES dining_tables(id) ON DELETE SET NULL, -- Mesa asociada; queda nula si se elimina la mesa
  mozo_id UUID REFERENCES users(id) ON DELETE SET NULL, -- Mozo que atendió el pedido
  cajero_id UUID REFERENCES users(id) ON DELETE SET NULL, -- Cajero que cobró el pedido
  estado order_status NOT NULL DEFAULT 'pendiente', -- Estado actual del flujo del pedido
  tipo VARCHAR(20) NOT NULL DEFAULT 'mesa', -- Origen del pedido: mesa o tienda
  requested_payment_method payment_method, -- Método de pago solicitado por el cliente
  tracking_code_hash CHAR(64), -- Hash del código de seguimiento del pedido
  notas TEXT, -- Observaciones libres del pedido
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0, -- Suma de líneas antes de cargos
  total NUMERIC(10,2) NOT NULL DEFAULT 0, -- Importe final a cobrar
  paid_at TIMESTAMPTZ, -- Momento en que se registró el pago
  ready_at TIMESTAMPTZ, -- Momento en que la cocina terminó el pedido
  delivered_at TIMESTAMPTZ, -- Momento en que se entregó al cliente
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha de creación del pedido
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de última modificación
); -- Cierra la definición de la tabla orders

CREATE UNIQUE INDEX IF NOT EXISTS orders_tracking_code_hash_unique -- Índice único del hash de seguimiento
  ON orders (tracking_code_hash) -- Se aplica sobre la cabecera de pedidos
  WHERE tracking_code_hash IS NOT NULL; -- Ignora pedidos sin código de seguimiento

-- Detalle / líneas del pedido --
CREATE TABLE IF NOT EXISTS order_items ( -- Crea la tabla de líneas de cada pedido
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID de la línea
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE, -- Pedido dueño de la línea; se borra con él
  product_id UUID REFERENCES products(id) ON DELETE SET NULL, -- Producto pedido; queda nulo si se elimina
  nombre VARCHAR(160) NOT NULL, -- Nombre del producto copiado al momento del pedido
  cantidad INT NOT NULL CHECK (cantidad > 0), -- Unidades pedidas, siempre positivas
  precio_unitario NUMERIC(10,2) NOT NULL, -- Precio unitario congelado de la venta
  subtotal NUMERIC(10,2) NOT NULL, -- Resultado de cantidad por precio unitario
  notas TEXT -- Observaciones específicas de la línea
); -- Cierra la definición de la tabla order_items

-- Datos de contacto y comprobante para pedidos de la tienda --
CREATE TABLE IF NOT EXISTS storefront_order_customers ( -- Crea datos del cliente para pedidos online
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, -- Un registro de cliente por pedido
  nombre VARCHAR(120) NOT NULL, -- Nombre del cliente de la tienda
  email VARCHAR(160), -- Correo opcional del cliente
  telefono VARCHAR(40), -- Teléfono opcional del cliente
  comprobante document_type NOT NULL, -- Tipo de comprobante solicitado
  tipo_documento VARCHAR(3) NOT NULL, -- DNI o RUC según el comprobante
  documento VARCHAR(30), -- Número de documento del cliente
  razon_social VARCHAR(160), -- Razón social requerida para facturas
  direccion_fiscal VARCHAR(240), -- Dirección fiscal de la factura
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha de registro del cliente
  CONSTRAINT storefront_order_customers_document_check CHECK ( -- Valida la relación entre comprobante y documento
    (comprobante = 'boleta' AND tipo_documento = 'DNI' -- Boleta exige tipo DNI
      AND (documento IS NULL OR documento ~ '^[0-9]{8}$') -- DNI opcional de ocho dígitos
      AND razon_social IS NULL AND direccion_fiscal IS NULL) -- Sin campos exclusivos de factura
    OR -- Alternativa para comprobantes de factura
    (comprobante = 'factura' AND tipo_documento = 'RUC' -- Factura exige tipo RUC
      AND documento ~ '^[0-9]{11}$' -- RUC de once dígitos
      AND NULLIF(BTRIM(razon_social), '') IS NOT NULL) -- Razón social no vacía
  ) -- Cierra la restricción de documento
); -- Cierra la definición de la tabla storefront_order_customers

-- Claves de reintento y respuesta cifrada para replays idempotentes --
CREATE TABLE IF NOT EXISTS storefront_order_requests ( -- Registra solicitudes idempotentes de la tienda
  idempotency_key_hash CHAR(64) PRIMARY KEY, -- Hash de la clave que identifica el intento
  request_hash CHAR(64) NOT NULL, -- Hash del contenido de la solicitud
  order_id UUID UNIQUE REFERENCES orders(id) ON DELETE CASCADE, -- Pedido creado por la solicitud
  tracking_code_ciphertext BYTEA, -- Código de seguimiento cifrado devuelto al cliente
  tracking_code_iv BYTEA, -- Vector de inicialización del cifrado del código
  tracking_code_auth_tag BYTEA, -- Etiqueta de autenticación del cifrado
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha en que se registró la solicitud
  CONSTRAINT storefront_order_requests_response_check CHECK ( -- Asegura que la respuesta cifrada sea completa o inexistente
    (order_id IS NULL AND tracking_code_ciphertext IS NULL AND tracking_code_iv IS NULL AND tracking_code_auth_tag IS NULL) -- Sin pedido implica sin respuesta cifrada
    OR -- Alternativa con respuesta
    (order_id IS NOT NULL AND tracking_code_ciphertext IS NOT NULL AND tracking_code_iv IS NOT NULL AND tracking_code_auth_tag IS NOT NULL) -- Con pedido exige los tres campos cifrados
  ) -- Cierra la restricción de respuesta
); -- Cierra la definición de la tabla storefront_order_requests

-- Pagos y comprobantes --
CREATE TABLE IF NOT EXISTS payments ( -- Crea la tabla de pagos cobrados
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID del pago
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE, -- Pedido pagado; se borra con él
  metodo payment_method NOT NULL, -- Medio de pago utilizado
  documento document_type NOT NULL DEFAULT 'boleta', -- Comprobante emitido por defecto
  serie VARCHAR(10), -- Serie del comprobante
  numero VARCHAR(20), -- Número del comprobante
  monto NUMERIC(10,2) NOT NULL, -- Importe cobrado
  referencia VARCHAR(120), -- Referencia de yape, tarjeta o transferencia
  cliente_nombre VARCHAR(160), -- Nombre del cliente en el comprobante
  cliente_documento VARCHAR(30), -- Documento del cliente en el comprobante
  cajero_id UUID REFERENCES users(id) ON DELETE SET NULL, -- Cajero que registró el cobro
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha del pago
); -- Cierra la definición de la tabla payments

-- Comentarios y estrellas de clientes --
CREATE TABLE IF NOT EXISTS reviews ( -- Crea la tabla de reseñas de clientes
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID de la reseña
  cliente_nombre VARCHAR(120) NOT NULL, -- Nombre de quien opinó
  calificacion INT NOT NULL CHECK (calificacion BETWEEN 1 AND 5), -- Estrellas entre uno y cinco
  comentario TEXT, -- Texto libre de la opinión
  product_id UUID REFERENCES products(id) ON DELETE SET NULL, -- Plato reseñado, si aplica
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE, -- Pedido reseñado, si aplica
  visible BOOLEAN NOT NULL DEFAULT TRUE, -- Permite ocultar una reseña moderada
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de publicación de la reseña
); -- Cierra la definición de la tabla reviews

CREATE UNIQUE INDEX IF NOT EXISTS reviews_order_id_unique -- Índice único para evitar varias reseñas por pedido
  ON reviews (order_id) -- Se aplica sobre el pedido reseñado
  WHERE order_id IS NOT NULL; -- Solo reseñas vinculadas a un pedido

-- Sesión de caja (apertura / cierre) --
CREATE TABLE IF NOT EXISTS cash_sessions ( -- Crea la tabla de sesiones de caja
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID de la sesión
  cajero_id UUID NOT NULL REFERENCES users(id), -- Cajero responsable de la sesión
  monto_inicial NUMERIC(10,2) NOT NULL DEFAULT 0, -- Dinero con el que se abrió la caja
  ingresos NUMERIC(10,2) NOT NULL DEFAULT 0, -- Total de entradas registradas
  egresos NUMERIC(10,2) NOT NULL DEFAULT 0, -- Total de salidas registradas
  monto_final NUMERIC(10,2), -- Dinero contado al cerrar
  monto_esperado NUMERIC(10,2), -- Dinero esperado según movimientos
  diferencia NUMERIC(10,2), -- Descuadre entre conteo y esperado
  notas TEXT, -- Observaciones del cierre
  abierta_en TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Momento de apertura de la caja
  cerrada_en TIMESTAMPTZ, -- Momento de cierre de la caja
  abierta BOOLEAN NOT NULL DEFAULT TRUE -- Indica si la sesión sigue abierta
); -- Cierra la definición de la tabla cash_sessions

-- Movimientos dentro de una sesión de caja --
CREATE TABLE IF NOT EXISTS cash_movements ( -- Crea la tabla de movimientos de caja
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID del movimiento
  session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE, -- Sesión a la que pertenece
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'egreso')), -- Solo permite entradas o salidas
  concepto VARCHAR(200) NOT NULL, -- Motivo del movimiento
  monto NUMERIC(10,2) NOT NULL, -- Importe del movimiento
  payment_id UUID REFERENCES payments(id) ON DELETE SET NULL, -- Pago relacionado, si aplica
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha del movimiento
); -- Cierra la definición de la tabla cash_movements

-- Notificaciones para el personal --
CREATE TABLE IF NOT EXISTS notifications ( -- Crea la tabla de avisos internos
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- Identificador UUID de la notificación
  titulo VARCHAR(160) NOT NULL, -- Título breve del aviso
  mensaje TEXT NOT NULL, -- Contenido del aviso
  tipo VARCHAR(40) NOT NULL DEFAULT 'info', -- Categoría visual de la notificación
  rol_destino user_role, -- Rol al que va dirigida, si aplica
  user_id UUID REFERENCES users(id) ON DELETE CASCADE, -- Usuario destinatario, si aplica
  leida BOOLEAN NOT NULL DEFAULT FALSE, -- Marca si ya fue leída
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- Fecha de creación del aviso
); -- Cierra la definición de la tabla notifications

-- Índices para consultas frecuentes --
CREATE INDEX IF NOT EXISTS idx_orders_estado ON orders(estado); -- Acelera el filtrado de pedidos por estado
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC); -- Acelera la lista de pedidos recientes
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at DESC); -- Acelera la lista de pagos recientes
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id); -- Acelera los platos por categoría
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, leida); -- Acelera los avisos por usuario y lectura
