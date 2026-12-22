-- Opción para apagar la detección del lector de códigos
ALTER TABLE "business_settings" ADD COLUMN "scannerEnabled" BOOLEAN NOT NULL DEFAULT true;
