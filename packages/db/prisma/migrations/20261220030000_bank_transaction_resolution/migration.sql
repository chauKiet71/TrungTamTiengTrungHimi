-- [VI] G2-18: Giáo vụ xử lý giao dịch ngân hàng. Gán tay giao dịch chưa khớp (ghi người gán), xử lý tiền thừa: trừ vào
--      đợt khác (APPLIED), đề xuất hoàn tiền (REFUND_PROPOSED, chờ Chủ TT) rồi Chủ TT xác nhận đã hoàn (REFUNDED), hoặc
--      đánh dấu giao dịch không phải tiền học phí (DISMISSED, chỉ với giao dịch chưa khớp).
-- [EN] G2-18: staff handle bank transactions. Manual assignment of unmatched transactions (records who assigned),
--      excess handling: applied to another installment (APPLIED), refund proposed (REFUND_PROPOSED, awaiting an owner)
--      then confirmed as refunded by an owner (REFUNDED), or marked as not tuition money (DISMISSED, unmatched only).

-- CreateEnum
CREATE TYPE "BankTransactionResolution" AS ENUM ('APPLIED', 'REFUND_PROPOSED', 'REFUNDED', 'DISMISSED');

-- AlterTable
ALTER TABLE "BankTransaction"
    ADD COLUMN "matchedById" UUID,
    ADD COLUMN "resolution" "BankTransactionResolution",
    ADD COLUMN "resolutionNote" VARCHAR(300),
    ADD COLUMN "proposedById" UUID,
    ADD COLUMN "proposedAt" TIMESTAMPTZ(3);

-- [VI] Các cột xử lý đi đúng cặp: đề xuất hoàn thì chưa xong và có người đề xuất; đã xong thì là áp/hoàn/bỏ qua; bỏ qua
--      chỉ cho giao dịch chưa khớp, còn lại chỉ cho giao dịch cần xử lý.
-- [EN] Resolution columns go together: a proposed refund is not done and has a proposer; done means applied, refunded
--      or dismissed; dismissal is for unmatched rows only, the rest for needs-review rows only.
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_resolution_fields"
  CHECK (
    ("proposedAt" IS NULL) = ("proposedById" IS NULL)
    AND ("resolution" IS DISTINCT FROM 'REFUND_PROPOSED' OR ("resolvedAt" IS NULL AND "proposedAt" IS NOT NULL))
    AND ("resolvedAt" IS NULL OR ("resolution" IS NOT NULL AND "resolution" IN ('APPLIED', 'REFUNDED', 'DISMISSED')))
    AND ("resolution" IS DISTINCT FROM 'DISMISSED' OR "status" = 'UNMATCHED')
    AND ("resolution" IS NULL OR "resolution" = 'DISMISSED' OR "status" = 'NEEDS_REVIEW')
  );
