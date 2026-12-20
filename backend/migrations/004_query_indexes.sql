-- Indexes for common joins and time-ordered queries on larger datasets.

CREATE INDEX IF NOT EXISTS idx_order_items_product_id
    ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id
    ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_product_id
    ON inventory(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_order_date
    ON orders(order_date);
