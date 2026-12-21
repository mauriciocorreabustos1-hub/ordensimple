-- Tienda online: diseño y reglas que elige el negocio, más fotos por producto, costo y zona del despacho,
-- enlace para que el cliente cambie o cancele su hora, y visitas de la tienda. Solo agrega; no cambia datos existentes.
CREATE TYPE "StoreEventKind" AS ENUM ('VIEW', 'PRODUCT', 'CART', 'CHECKOUT');

ALTER TABLE "business" ADD COLUMN "storeConfig" JSONB;
ALTER TABLE "product" ADD COLUMN "gallery" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "web_order" ADD COLUMN "address" TEXT;
ALTER TABLE "web_order" ADD COLUMN "zoneName" TEXT;
ALTER TABLE "web_order" ADD COLUMN "deliveryFee" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "appointment" ADD COLUMN "manageToken" TEXT;
CREATE UNIQUE INDEX "appointment_manageToken_key" ON "appointment"("manageToken");

CREATE TABLE "store_event" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "kind" "StoreEventKind" NOT NULL,
    "productId" TEXT,
    "visitor" TEXT NOT NULL,
    "source" TEXT,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "store_event_businessId_createdAt_idx" ON "store_event"("businessId", "createdAt");
CREATE INDEX "store_event_businessId_visitor_kind_createdAt_idx" ON "store_event"("businessId", "visitor", "kind", "createdAt");
ALTER TABLE "store_event" ADD CONSTRAINT "store_event_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
