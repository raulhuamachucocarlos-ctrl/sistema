ALTER TABLE reviews -- Modifica la tabla de reseñas
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders(id) ON DELETE CASCADE; -- Vincula la reseña a un pedido si la columna no existe

CREATE UNIQUE INDEX IF NOT EXISTS reviews_order_id_unique -- Crea índice único para limitar reseñas por pedido
  ON reviews (order_id) -- Indexa la columna de pedido reseñado
  WHERE order_id IS NOT NULL; -- Solo aplica a reseñas vinculadas a un pedido
