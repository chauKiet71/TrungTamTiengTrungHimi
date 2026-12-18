-- [VI] G1-15: bảng nhịp chạy tác vụ định kỳ và sổ lỗi tự host cho ô "Tình trạng hệ thống". ttt_app có SELECT, INSERT,
--      UPDATE, DELETE nhờ DEFAULT PRIVILEGES của migration audit_log_append_only.
-- [EN] G1-15: scheduled job heartbeats and the self-hosted error log for the system health tile. ttt_app gets SELECT,
--      INSERT, UPDATE, DELETE through the DEFAULT PRIVILEGES set in the audit_log_append_only migration.
-- @req 9.1, 8.1

-- CreateEnum
CREATE TYPE "JobRunStatus" AS ENUM ('RUNNING', 'OK', 'FAILED');

-- CreateTable
CREATE TABLE "JobHeartbeat" (
    "job" VARCHAR(64) NOT NULL,
    "lastStatus" "JobRunStatus" NOT NULL,
    "lastStartedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastFinishedAt" TIMESTAMPTZ(3),
    "lastSuccessAt" TIMESTAMPTZ(3),
    "lastDurationMs" INTEGER,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),
    "details" JSONB,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "JobHeartbeat_pkey" PRIMARY KEY ("job")
);

-- CreateTable
CREATE TABLE "ErrorEvent" (
    "id" UUID NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "service" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "message" VARCHAR(500) NOT NULL,
    "location" VARCHAR(200),
    "stack" VARCHAR(4000),
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ErrorEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ErrorEvent_fingerprint_key" ON "ErrorEvent"("fingerprint");

-- CreateIndex
CREATE INDEX "ErrorEvent_lastSeenAt_idx" ON "ErrorEvent"("lastSeenAt");
