-- Solo agrega: ningún gasto, pago ni documento cambia de monto.

-- De qué pago pendiente salió cada gasto (antes solo se sabía el último). Así los abonos siguen a su factura.
ALTER TABLE "expense" ADD COLUMN "payableId" TEXT;
CREATE INDEX "expense_payableId_idx" ON "expense"("payableId");
ALTER TABLE "expense" ADD CONSTRAINT "expense_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "payable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "expense" e SET "payableId" = p."id" FROM "payable" p WHERE p."expenseId" = e."id" AND p."businessId" = e."businessId";

-- Por qué el IVA de una compra no se descuenta, y si una nota ajustó la deuda de su factura.
ALTER TABLE "tax_document" ADD COLUMN "noVat" TEXT;
ALTER TABLE "tax_document" ADD COLUMN "adjusted" BOOLEAN NOT NULL DEFAULT false;
UPDATE "tax_document" SET "adjusted" = true WHERE "payableId" IS NOT NULL AND "type" IN (60, 61);
