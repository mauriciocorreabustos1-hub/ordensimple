-- Secciones del inicio que cada persona esconde.
ALTER TABLE "business_member" ADD COLUMN "hiddenWidgets" TEXT[] DEFAULT ARRAY[]::TEXT[];
