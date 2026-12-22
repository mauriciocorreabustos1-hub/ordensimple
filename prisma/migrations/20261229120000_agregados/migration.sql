-- Agregados por producto ("sin cebolla", "extra queso"): grupos con sus opciones y precio extra.
ALTER TABLE "product" ADD COLUMN "addons" JSONB NOT NULL DEFAULT '[]';
