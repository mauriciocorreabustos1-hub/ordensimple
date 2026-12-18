-- AlterTable
ALTER TABLE "user" ADD COLUMN     "isTest" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "email_send" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT,
    "url" TEXT,
    "messageId" TEXT,
    "failed" BOOLEAN NOT NULL DEFAULT false,
    "deliveredAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "complainedAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_send_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reactivation_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "segments" TEXT[] DEFAULT ARRAY['configurar', 'primera', 'volver']::TEXT[],
    "gapDays" INTEGER NOT NULL DEFAULT 14,
    "maxPerPerson" INTEGER NOT NULL DEFAULT 3,
    "dailyLimit" INTEGER NOT NULL DEFAULT 30,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reactivation_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_send_messageId_key" ON "email_send"("messageId");

-- CreateIndex
CREATE INDEX "email_send_campaignId_idx" ON "email_send"("campaignId");

-- CreateIndex
CREATE INDEX "email_send_userId_createdAt_idx" ON "email_send"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "user_createdAt_idx" ON "user"("createdAt");

-- CreateIndex
CREATE INDEX "sale_businessId_createdAt_idx" ON "sale"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "email_campaign_createdAt_idx" ON "email_campaign"("createdAt");

-- AddForeignKey
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "email_campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

