-- Lotes con vencimiento y recetas dentro de recetas. Solo agrega: no cambia ni borra datos.
-- AlterTable
ALTER TABLE "recipe" ADD COLUMN     "batchQty" DOUBLE PRECISION,
ADD COLUMN     "batchUnit" TEXT;

-- AlterTable
ALTER TABLE "recipe_item" ADD COLUMN     "subRecipeId" TEXT,
ALTER COLUMN "materialId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "product_lot" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "code" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "remaining" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_lot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_lot_productId_expiresAt_idx" ON "product_lot"("productId", "expiresAt");

-- CreateIndex
CREATE INDEX "product_lot_businessId_expiresAt_idx" ON "product_lot"("businessId", "expiresAt");

-- CreateIndex
CREATE INDEX "recipe_item_subRecipeId_idx" ON "recipe_item"("subRecipeId");

-- AddForeignKey
ALTER TABLE "product_lot" ADD CONSTRAINT "product_lot_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_lot" ADD CONSTRAINT "product_lot_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_item" ADD CONSTRAINT "recipe_item_subRecipeId_fkey" FOREIGN KEY ("subRecipeId") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada ingrediente es un material o una receta, nunca los dos ni ninguno.
ALTER TABLE "recipe_item" ADD CONSTRAINT "recipe_item_source_check" CHECK (("materialId" IS NULL) <> ("subRecipeId" IS NULL));

-- Cuando baja el stock de un producto, por cualquier vía, los lotes no pueden sumar más que lo que queda.
-- Primero sale lo que no tiene fecha y después lo del lote que vence antes.
CREATE FUNCTION "product_lot_consume"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  excess double precision;
  lot record;
  take double precision;
BEGIN
  SELECT COALESCE(SUM("remaining"), 0) - GREATEST(NEW."stock", 0) INTO excess FROM "product_lot" WHERE "productId" = NEW."id" AND "remaining" > 0;
  IF excess <= 0.0005 THEN
    RETURN NULL;
  END IF;
  FOR lot IN SELECT "id", "remaining" FROM "product_lot" WHERE "productId" = NEW."id" AND "remaining" > 0 ORDER BY "expiresAt", "createdAt", "id" FOR UPDATE LOOP
    EXIT WHEN excess <= 0.0005;
    take := LEAST(lot."remaining", excess);
    UPDATE "product_lot" SET "remaining" = GREATEST(0, ROUND((lot."remaining" - take)::numeric, 3)::double precision) WHERE "id" = lot."id";
    excess := excess - take;
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "product_stock_lots" AFTER UPDATE OF "stock" ON "product" FOR EACH ROW WHEN (NEW."stock" < OLD."stock") EXECUTE FUNCTION "product_lot_consume"();

-- El próximo vencimiento del producto es el del lote con stock que vence antes.
CREATE FUNCTION "product_lot_next_expiry"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  pid text;
BEGIN
  IF TG_OP = 'DELETE' THEN pid := OLD."productId"; ELSE pid := NEW."productId"; END IF;
  UPDATE "product" SET "expiresAt" = (SELECT MIN("expiresAt") FROM "product_lot" WHERE "productId" = pid AND "remaining" > 0) WHERE "id" = pid;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "product_lot_expiry" AFTER INSERT OR DELETE OR UPDATE OF "remaining", "expiresAt" ON "product_lot" FOR EACH ROW EXECUTE FUNCTION "product_lot_next_expiry"();
