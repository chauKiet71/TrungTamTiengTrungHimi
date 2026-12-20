-- [VI] G6-02: lương GV (mục 3J). Chủ TT chốt lương một tháng thì số buổi, phút dạy, số tiền từng GV được đóng băng.
--      Kiểm thêm: ngày tháng là ngày đầu tháng, số đếm và số tiền không âm. Giữ 10 năm (mục 8.1).
-- [EN] G6-02: teacher payroll (section 3J). Closing a month freezes each teacher's sessions, minutes and amount.
--      Extra checks: the month is a first day, counts and amounts are non-negative. Kept 10 years (section 8.1).

-- CreateTable
CREATE TABLE "PayrollRun" (
    "id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "totalVnd" BIGINT NOT NULL,
    "closedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedById" UUID NOT NULL,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PayrollRun_month_check" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "PayrollRun_total_check" CHECK ("totalVnd" >= 0)
);

-- CreateTable
CREATE TABLE "PayrollLine" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "sessions" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "unpriced" INTEGER NOT NULL,
    "amountVnd" BIGINT NOT NULL,

    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PayrollLine_counts_check" CHECK (
        "sessions" >= 0 AND "minutes" >= 0 AND "unpriced" >= 0 AND "unpriced" <= "sessions"
    ),
    CONSTRAINT "PayrollLine_amount_check" CHECK ("amountVnd" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_month_key" ON "PayrollRun"("month");

-- CreateIndex
CREATE INDEX "PayrollLine_teacherId_idx" ON "PayrollLine"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollLine_runId_teacherId_key" ON "PayrollLine"("runId", "teacherId");

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
