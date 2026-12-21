-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'SENT', 'PARTIAL', 'RECEIVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "expense" ADD COLUMN     "paidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "inventory_movement" ADD COLUMN     "transformationId" TEXT;

-- AlterTable
ALTER TABLE "payable" ADD COLUMN     "paidAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "product" ADD COLUMN     "variantGroup" TEXT,
ADD COLUMN     "variantName" TEXT;

-- CreateTable
CREATE TABLE "combo_item" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "comboId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "combo_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_change" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "costBefore" INTEGER NOT NULL,
    "costAfter" INTEGER NOT NULL,
    "priceBefore" INTEGER NOT NULL,
    "priceAfter" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "detail" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_change_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transformation" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "sourceId" TEXT,
    "sourceName" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'u',
    "quantity" DOUBLE PRECISION NOT NULL,
    "cost" INTEGER NOT NULL,
    "waste" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outputs" JSONB NOT NULL,
    "note" TEXT,
    "undoneAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transformation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "supplierId" TEXT,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "expectedAt" TIMESTAMP(3),
    "total" INTEGER NOT NULL DEFAULT 0,
    "receivedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_item" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT,
    "description" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'u',
    "quantity" DOUBLE PRECISION NOT NULL,
    "received" DOUBLE PRECISION,
    "unitCost" INTEGER NOT NULL,

    CONSTRAINT "purchase_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_deposit" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_deposit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "combo_item_businessId_idx" ON "combo_item"("businessId");

-- CreateIndex
CREATE INDEX "combo_item_productId_idx" ON "combo_item"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "combo_item_comboId_productId_key" ON "combo_item"("comboId", "productId");

-- CreateIndex
CREATE INDEX "price_change_businessId_createdAt_idx" ON "price_change"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "price_change_productId_createdAt_idx" ON "price_change"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "transformation_businessId_createdAt_idx" ON "transformation"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "purchase_order_businessId_status_idx" ON "purchase_order"("businessId", "status");

-- CreateIndex
CREATE INDEX "purchase_order_supplierId_idx" ON "purchase_order"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_businessId_number_key" ON "purchase_order"("businessId", "number");

-- CreateIndex
CREATE INDEX "purchase_order_item_orderId_idx" ON "purchase_order_item"("orderId");

-- CreateIndex
CREATE INDEX "purchase_order_item_productId_idx" ON "purchase_order_item"("productId");

-- CreateIndex
CREATE INDEX "payment_deposit_businessId_date_idx" ON "payment_deposit"("businessId", "date");

-- CreateIndex
CREATE INDEX "expense_businessId_paidAt_idx" ON "expense"("businessId", "paidAt");

-- CreateIndex
CREATE INDEX "inventory_movement_transformationId_idx" ON "inventory_movement"("transformationId");

-- CreateIndex
CREATE INDEX "product_businessId_variantGroup_idx" ON "product"("businessId", "variantGroup");

-- AddForeignKey
ALTER TABLE "combo_item" ADD CONSTRAINT "combo_item_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combo_item" ADD CONSTRAINT "combo_item_comboId_fkey" FOREIGN KEY ("comboId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combo_item" ADD CONSTRAINT "combo_item_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_change" ADD CONSTRAINT "price_change_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_change" ADD CONSTRAINT "price_change_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transformation" ADD CONSTRAINT "transformation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "purchase_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_deposit" ADD CONSTRAINT "payment_deposit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Las facturas ya pagadas: el dinero salió el día del pago, no el de la factura. Solo se copia la fecha del pago.
UPDATE "expense" e SET "paidAt" = p."paidAt"
FROM "payable" p
WHERE p."expenseId" = e."id" AND p."paidAt" IS NOT NULL AND p."businessId" = e."businessId";
