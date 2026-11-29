-- CreateEnum
CREATE TYPE "SellerCommissionStatus" AS ENUM ('PENDING', 'PAID', 'VOID');

-- AlterTable
ALTER TABLE "business" ADD COLUMN     "sellerAssignedAt" TIMESTAMP(3),
ADD COLUMN     "sellerId" TEXT;

-- AlterTable
ALTER TABLE "subscription" ADD COLUMN     "fullAmount" INTEGER;

-- CreateTable
CREATE TABLE "seller_program" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "commissionPercent" INTEGER NOT NULL DEFAULT 30,
    "commissionPayments" INTEGER NOT NULL DEFAULT 12,
    "firstMonthDiscount" INTEGER NOT NULL DEFAULT 50,
    "holdDays" INTEGER NOT NULL DEFAULT 30,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "phone" TEXT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_commission" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "chargeKey" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "paidAmount" INTEGER NOT NULL,
    "percent" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "chargedAt" TIMESTAMP(3) NOT NULL,
    "availableAt" TIMESTAMP(3) NOT NULL,
    "status" "SellerCommissionStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_commission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_email_key" ON "seller"("email");

-- CreateIndex
CREATE UNIQUE INDEX "seller_code_key" ON "seller"("code");

-- CreateIndex
CREATE UNIQUE INDEX "seller_commission_chargeKey_key" ON "seller_commission"("chargeKey");

-- CreateIndex
CREATE INDEX "seller_commission_sellerId_status_idx" ON "seller_commission"("sellerId", "status");

-- CreateIndex
CREATE INDEX "seller_commission_businessId_idx" ON "seller_commission"("businessId");

-- CreateIndex
CREATE INDEX "business_sellerId_idx" ON "business"("sellerId");

-- AddForeignKey
ALTER TABLE "business" ADD CONSTRAINT "business_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "seller"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_commission" ADD CONSTRAINT "seller_commission_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_commission" ADD CONSTRAINT "seller_commission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_commission" ADD CONSTRAINT "seller_commission_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

