-- Códigos de descuento solo para el primer cobro (promociones de temporada).
ALTER TABLE "coupon" ADD COLUMN "firstMonthOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "business" ADD COLUMN "discountFirstMonthOnly" BOOLEAN NOT NULL DEFAULT false;

-- Código de Navidad: 30 % en el primer mes, canjeable hasta el 6 de enero de 2027 a las 23:59 (hora de Chile).
INSERT INTO "coupon" ("id", "code", "kind", "plan", "percentOff", "firstMonthOnly", "expiresAt", "active", "note", "createdBy")
VALUES ('navidad30-2026', 'NAVIDAD30', 'PERCENT', 'PRO', 30, true, '2027-01-07 02:59:59.999', true, 'Navidad 2026: 30 % en el primer mes', 'sistema')
ON CONFLICT ("code") DO NOTHING;
