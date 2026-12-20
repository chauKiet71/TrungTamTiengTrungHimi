-- [VI] G3-12 moderation: vi phạm chat (đếm 3 lần trong 7 ngày, báo Chủ TT một lần) và tạm khóa chat. Chỉ thêm bảng mới.
-- [EN] G3-12 moderation: chat violations (3 within 7 days alert the owner once) and chat suspensions. New tables only.

-- CreateTable
CREATE TABLE "ChatViolation" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "alertedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ChatViolation_pkey" PRIMARY KEY ("id"),
    -- [VI] Báo sau khi vi phạm xảy ra. / [EN] An alert comes after the violation.
    CONSTRAINT "ChatViolation_alert_after" CHECK ("alertedAt" IS NULL OR "alertedAt" >= "occurredAt")
);

-- CreateTable
CREATE TABLE "ChatSuspension" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "reason" VARCHAR(300) NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liftedAt" TIMESTAMPTZ(3),
    "liftedById" UUID,

    CONSTRAINT "ChatSuspension_pkey" PRIMARY KEY ("id"),
    -- [VI] Hết hạn sau khi bắt đầu; lý do 5–300 ký tự; mở khóa thì có người mở. / [EN] Ends after it starts; a 5–300
    --      char reason; a lift records who lifted it.
    CONSTRAINT "ChatSuspension_ends_after_start" CHECK ("endsAt" IS NULL OR "endsAt" > "startsAt"),
    CONSTRAINT "ChatSuspension_reason_length" CHECK (char_length(btrim("reason")) >= 5),
    CONSTRAINT "ChatSuspension_lift_pair" CHECK (("liftedAt" IS NULL) = ("liftedById" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "ChatViolation_messageId_key" ON "ChatViolation"("messageId");

-- CreateIndex
CREATE INDEX "ChatViolation_userId_occurredAt_idx" ON "ChatViolation"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "ChatSuspension_userId_liftedAt_idx" ON "ChatSuspension"("userId", "liftedAt");

-- [VI] Mỗi người chỉ một lần khóa chưa mở. / [EN] One unlifted suspension per person.
CREATE UNIQUE INDEX "ChatSuspension_one_open" ON "ChatSuspension"("userId") WHERE "liftedAt" IS NULL;

-- AddForeignKey
ALTER TABLE "ChatViolation" ADD CONSTRAINT "ChatViolation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatSuspension" ADD CONSTRAINT "ChatSuspension_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatSuspension" ADD CONSTRAINT "ChatSuspension_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
