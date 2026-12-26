-- Live update for the shared Zirr project: brings a database that already ran 20261129200000_pos.sql up to the
-- current generated schema. A fresh database gets this from 20261129200000_pos.sql, so here it is a no-op.
--
-- The short number on a receipt (1001, 1002, ...). Each till counts its own, so two tills can both have a 1042:
-- the id stays the key. Sales from before there were numbers keep NULL. Until this has run, tills push their
-- sales without the number and only show their own.
ALTER TABLE pos.transactions ADD COLUMN IF NOT EXISTS sale_number INTEGER;
