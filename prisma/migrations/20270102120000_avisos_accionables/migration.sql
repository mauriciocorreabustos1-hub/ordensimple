-- Avisos: uno nuevo del mismo tema reemplaza al anterior, y cada persona puede marcarlos como listos.
ALTER TABLE "notification" ADD COLUMN "tag" TEXT;
ALTER TABLE "notification" ADD COLUMN "doneAt" TIMESTAMP(3);

-- Recordatorios de pagos configurables y resumen del día (apagado hasta que el negocio lo active).
ALTER TABLE "business_settings" ADD COLUMN "paymentReminders" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "business_settings" ADD COLUMN "paymentReminderDays" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "business_settings" ADD COLUMN "lastPaymentReminderAt" TIMESTAMP(3);
ALTER TABLE "business_settings" ADD COLUMN "dailySummary" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "business_settings" ADD COLUMN "lastDailySummaryAt" TIMESTAMP(3);

-- Últimos gastos anotados (actividad reciente en Inicio).
CREATE INDEX "expense_businessId_createdAt_idx" ON "expense"("businessId", "createdAt");
