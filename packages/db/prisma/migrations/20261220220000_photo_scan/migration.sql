-- [VI] G5-04: ảnh đại diện đi qua bộ quét OCR/QR thay cho duyệt tay. Thêm kết quả quét vào ProfilePhoto. Ảnh đang chờ
--      duyệt tay từ trước (gửi trước khi có bộ quét) được đưa vào hàng quét: đánh dấu đang quét và tạo yêu cầu quét cho
--      từng ảnh, nên sạch thì tự duyệt, có phát hiện thì vẫn chờ người duyệt.
-- [EN] G5-04: avatars go through the OCR/QR scanner instead of manual review. Adds the scan outcome to ProfilePhoto.
--      Photos already waiting for manual review (sent before the scanner) join the scan queue: marked as scanning, with
--      one scan request each, so clean ones are auto-approved and hits still wait for a reviewer.

-- AlterTable
ALTER TABLE "ProfilePhoto" ADD COLUMN "scanStatus" "ScanStatus",
ADD COLUMN "scanFindings" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "ProfilePhoto" SET "scanStatus" = 'PENDING' WHERE "status" = 'PENDING';

INSERT INTO "ScanRequest" ("id", "subjectType", "subjectId", "fileKey", "contentType")
SELECT gen_random_uuid(), 'profilePhoto', "id", "fileKey", "contentType"
FROM "ProfilePhoto"
WHERE "status" = 'PENDING'
ON CONFLICT ("subjectType", "subjectId") DO NOTHING;
