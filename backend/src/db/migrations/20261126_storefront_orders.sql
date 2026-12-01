ALTER TABLE dining_tables -- Modifica la tabla de mesas
  ADD COLUMN IF NOT EXISTS qr_token_hash CHAR(64); -- Añade el hash del token QR si aún no existe

CREATE UNIQUE INDEX IF NOT EXISTS dining_tables_qr_token_hash_unique -- Crea un índice único para el hash del QR
  ON dining_tables (qr_token_hash) -- Indexa la columna de hash de las mesas
  WHERE qr_token_hash IS NOT NULL; -- Solo considera mesas con QR asignado

ALTER TABLE orders -- Modifica la tabla de pedidos
  ADD COLUMN IF NOT EXISTS requested_payment_method payment_method, -- Añade el método de pago solicitado
  ADD COLUMN IF NOT EXISTS tracking_code_hash CHAR(64); -- Añade el hash del código de seguimiento

CREATE UNIQUE INDEX IF NOT EXISTS orders_tracking_code_hash_unique -- Crea un índice único para el hash de seguimiento
  ON orders (tracking_code_hash) -- Indexa la columna de hash en los pedidos
  WHERE tracking_code_hash IS NOT NULL; -- Ignora pedidos sin código de seguimiento

CREATE TABLE IF NOT EXISTS storefront_order_customers ( -- Crea la tabla de datos del cliente de la tienda
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, -- Relación uno a uno con el pedido
  nombre VARCHAR(120) NOT NULL, -- Nombre obligatorio del cliente
  email VARCHAR(160) NOT NULL, -- Correo obligatorio en esta versión
  telefono VARCHAR(40) NOT NULL, -- Teléfono obligatorio en esta versión
  comprobante document_type NOT NULL, -- Comprobante solicitado por el cliente
  tipo_documento VARCHAR(3) NOT NULL, -- Tipo de documento: DNI o RUC
  documento VARCHAR(30) NOT NULL, -- Número de documento obligatorio en esta versión
  razon_social VARCHAR(160), -- Razón social opcional para facturas
  direccion_fiscal VARCHAR(240), -- Dirección fiscal opcional para facturas
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha de creación del registro
  CONSTRAINT storefront_order_customers_document_check CHECK ( -- Valida comprobante y documento
    (comprobante = 'boleta' AND tipo_documento = 'DNI' AND razon_social IS NULL AND direccion_fiscal IS NULL) -- Boleta usa DNI sin datos de factura
    OR -- Alternativa para factura
    (comprobante = 'factura' AND tipo_documento = 'RUC' AND razon_social IS NOT NULL AND direccion_fiscal IS NOT NULL) -- Factura usa RUC con datos fiscales
  ) -- Cierra la restricción de documento
); -- Cierra la definición de la tabla storefront_order_customers

CREATE TABLE IF NOT EXISTS storefront_order_requests ( -- Crea la tabla de solicitudes idempotentes
  idempotency_key_hash CHAR(64) PRIMARY KEY, -- Hash de la clave de idempotencia
  request_hash CHAR(64) NOT NULL, -- Hash del contenido de la solicitud
  order_id UUID UNIQUE REFERENCES orders(id) ON DELETE CASCADE, -- Pedido generado por la solicitud
  tracking_code_ciphertext BYTEA, -- Código de seguimiento cifrado
  tracking_code_iv BYTEA, -- Vector de inicialización del cifrado
  tracking_code_auth_tag BYTEA, -- Etiqueta de autenticación del cifrado
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Fecha de registro de la solicitud
  CONSTRAINT storefront_order_requests_response_check CHECK ( -- Exige respuesta cifrada completa o inexistente
    (order_id IS NULL AND tracking_code_ciphertext IS NULL AND tracking_code_iv IS NULL AND tracking_code_auth_tag IS NULL) -- Sin pedido implica sin respuesta
    OR -- Alternativa con respuesta
    (order_id IS NOT NULL AND tracking_code_ciphertext IS NOT NULL AND tracking_code_iv IS NOT NULL AND tracking_code_auth_tag IS NOT NULL) -- Con pedido exige los tres campos cifrados
  ) -- Cierra la restricción de respuesta
); -- Cierra la definición de la tabla storefront_order_requests
