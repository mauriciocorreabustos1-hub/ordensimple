-- Pago dividido, precio por mayor y clientes mayoristas. Solo agrega: no cambia ni borra datos.
-- AlterTable
ALTER TABLE "product" ADD COLUMN     "wholesaleMin" DOUBLE PRECISION,
ADD COLUMN     "wholesalePrice" INTEGER;

-- AlterTable
ALTER TABLE "customer" ADD COLUMN     "wholesale" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "customer_payment" ADD COLUMN     "saleId" TEXT;

-- CreateTable
CREATE TABLE "sale_payment" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sale_payment_saleId_idx" ON "sale_payment"("saleId");

-- CreateIndex
CREATE INDEX "customer_payment_saleId_idx" ON "customer_payment"("saleId");

-- AddForeignKey
ALTER TABLE "sale_payment" ADD CONSTRAINT "sale_payment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payment" ADD CONSTRAINT "customer_payment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

