ALTER TABLE dining_tables -- Modifica la tabla de mesas
  ADD COLUMN IF NOT EXISTS qr_token_ciphertext BYTEA, -- Añade el token QR cifrado si no existe
  ADD COLUMN IF NOT EXISTS qr_token_iv BYTEA, -- Añade el vector de inicialización si no existe
  ADD COLUMN IF NOT EXISTS qr_token_auth_tag BYTEA; -- Añade la etiqueta de autenticación si no existe

DO $$ -- Inicia el bloque que crea la restricción de cifrado
BEGIN -- Inicia la lógica del bloque
  IF NOT EXISTS ( -- Comprueba que la restricción aún no esté creada
    SELECT 1 -- Selecciona un marcador de existencia
    FROM pg_constraint -- Consulta el catálogo de restricciones
    WHERE conrelid = 'dining_tables'::regclass -- Filtra las restricciones de la tabla de mesas
      AND conname = 'dining_tables_qr_token_encryption_check' -- Filtra por el nombre de la restricción
  ) THEN -- Si no existe, procede a crearla
    ALTER TABLE dining_tables -- Modifica nuevamente la tabla de mesas
      ADD CONSTRAINT dining_tables_qr_token_encryption_check CHECK ( -- Añade la restricción de coherencia del cifrado
        (qr_token_ciphertext IS NULL AND qr_token_iv IS NULL AND qr_token_auth_tag IS NULL) -- Sin QR: las tres columnas son nulas
        OR -- Alternativa con QR presente
        (qr_token_ciphertext IS NOT NULL AND qr_token_iv IS NOT NULL AND qr_token_auth_tag IS NOT NULL) -- Con QR: las tres columnas deben existir
      ); -- Cierra la restricción de cifrado
  END IF; -- Cierra la comprobación de existencia
END; -- Termina la lógica del bloque
$$; -- Cierra y ejecuta el bloque DO
