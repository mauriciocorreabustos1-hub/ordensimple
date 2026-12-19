-- CreateTable
CREATE TABLE "admin_goal" (
    "month" TEXT NOT NULL,
    "signups" INTEGER,
    "activation" DOUBLE PRECISION,
    "conversion" DOUBLE PRECISION,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_goal_pkey" PRIMARY KEY ("month")
);

-- CreateTable
CREATE TABLE "owner_report_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastWeek" TEXT,

    CONSTRAINT "owner_report_settings_pkey" PRIMARY KEY ("id")
);
