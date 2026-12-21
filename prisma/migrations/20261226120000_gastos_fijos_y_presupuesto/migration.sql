-- Gastos fijos, presupuesto por categoría y gastos anotados solos. Solo agrega: no cambia ni borra datos.
-- AlterTable
ALTER TABLE "expense_category" ADD COLUMN     "monthlyBudget" INTEGER;

-- AlterTable
ALTER TABLE "expense" ADD COLUMN     "automatic" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "fixed_expense" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "day" INTEGER NOT NULL,
    "automatic" BOOLEAN NOT NULL DEFAULT true,
    "hasInvoice" BOOLEAN NOT NULL DEFAULT false,
    "categoryId" TEXT,
    "supplierId" TEXT,
    "lastMonth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fixed_expense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fixed_expense_businessId_idx" ON "fixed_expense"("businessId");

-- AddForeignKey
ALTER TABLE "fixed_expense" ADD CONSTRAINT "fixed_expense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_expense" ADD CONSTRAINT "fixed_expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "expense_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_expense" ADD CONSTRAINT "fixed_expense_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

