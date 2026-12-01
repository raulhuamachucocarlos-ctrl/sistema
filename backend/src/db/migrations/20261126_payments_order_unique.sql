DO $$ -- Inicia el bloque anónimo que valida duplicados antes de crear la restricción
DECLARE -- Declara la variable usada para guardar los ids duplicados
  duplicate_order_ids TEXT; -- Almacena hasta 20 ids de pedidos con pagos repetidos
BEGIN -- Inicia la lógica principal del bloque
  SELECT string_agg(order_id::TEXT, ', ' ORDER BY order_id) -- Concatena los ids duplicados como texto ordenado
    INTO duplicate_order_ids -- Asigna el resultado a la variable declarada
  FROM ( -- Inicia la subconsulta que busca pedidos con más de un pago
    SELECT order_id -- Selecciona el id de pedido repetido
    FROM payments -- Lee la tabla de pagos
    GROUP BY order_id -- Agrupa los pagos por pedido
    HAVING COUNT(*) > 1 -- Conserva solo los pedidos con más de un pago
    ORDER BY order_id -- Ordena los ids para mostrarlos de forma estable
    LIMIT 20 -- Limita la lista a 20 ids
  ) AS duplicate_orders; -- Cierra la subconsulta y le asigna un alias

  IF duplicate_order_ids IS NOT NULL THEN -- Si existen duplicados, aborta la migración
    RAISE EXCEPTION -- Lanza un error con el detalle de los pedidos duplicados
      'No se puede añadir la restricción única payments(order_id): existen pagos duplicados para estos pedidos (máximo 20 IDs): %', -- Mensaje de error con marcador para los ids
      duplicate_order_ids; -- Sustituye el marcador por la lista de ids
  END IF; -- Cierra la condición de duplicados
END; -- Termina la lógica del bloque anónimo
$$; -- Cierra y ejecuta el bloque DO

ALTER TABLE payments -- Modifica la tabla de pagos
  ADD CONSTRAINT payments_order_id_unique UNIQUE (order_id); -- Garantiza un único pago por pedido
