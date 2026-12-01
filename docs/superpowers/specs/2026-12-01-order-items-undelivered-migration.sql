-- Pedidos: cantidad marcada como "no entregado" por el proveedor (historial de faltantes).
ALTER TABLE order_items ADD COLUMN undelivered_quantity INT NOT NULL DEFAULT 0;
