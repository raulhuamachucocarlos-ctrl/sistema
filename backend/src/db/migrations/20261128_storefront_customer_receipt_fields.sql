ALTER TABLE storefront_order_customers -- Modifica la tabla de clientes de la tienda
  ALTER COLUMN email DROP NOT NULL, -- Permite correo opcional
  ALTER COLUMN telefono DROP NOT NULL, -- Permite teléfono opcional
  ALTER COLUMN documento DROP NOT NULL; -- Permite documento opcional para boletas

ALTER TABLE storefront_order_customers -- Modifica nuevamente la tabla de clientes
  DROP CONSTRAINT IF EXISTS storefront_order_customers_document_check; -- Elimina la validación antigua si existe

ALTER TABLE storefront_order_customers -- Modifica la tabla para instalar la nueva validación
  ADD CONSTRAINT storefront_order_customers_document_check CHECK ( -- Valida comprobante, documento y datos fiscales
    (comprobante = 'boleta' AND tipo_documento = 'DNI' -- Boleta exige DNI
      AND (documento IS NULL OR documento ~ '^[0-9]{8}$') -- DNI opcional de ocho dígitos
      AND razon_social IS NULL AND direccion_fiscal IS NULL) -- Sin razón social ni dirección fiscal
    OR -- Alternativa para facturas
    (comprobante = 'factura' AND tipo_documento = 'RUC' -- Factura exige RUC
      AND documento IS NOT NULL AND documento ~ '^[0-9]{11}$' -- RUC obligatorio de once dígitos
      AND NULLIF(BTRIM(razon_social), '') IS NOT NULL) -- Razón social no vacía
  ); -- Cierra la nueva restricción de documento
