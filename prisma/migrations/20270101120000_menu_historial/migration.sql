-- Avisos automáticos (stock, pagos, fiado, pedidos) que quedan guardados dentro de la app.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ALERT';

-- Menú de cada persona: secciones favoritas y grupos cerrados.
ALTER TABLE "business_member" ADD COLUMN "favorites" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "business_member" ADD COLUMN "closedGroups" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Cuotas de préstamos pagadas: de qué préstamo son.
ALTER TABLE "owner_withdrawal" ADD COLUMN "loanId" TEXT;

-- Historial del negocio: quién cambió o borró algo.
CREATE TABLE "activity_log" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "activity_log_businessId_createdAt_idx" ON "activity_log"("businessId", "createdAt");
CREATE INDEX "activity_log_createdAt_idx" ON "activity_log"("createdAt");
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
