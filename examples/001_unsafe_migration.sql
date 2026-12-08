-- Example migration illustrating lock hazards caught by pglockvet
CREATE INDEX idx_orders_status ON orders (status);

ALTER TABLE orders ADD CONSTRAINT fk_orders_user
  FOREIGN KEY (user_id) REFERENCES users (id);
