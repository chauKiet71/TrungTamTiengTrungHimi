-- [VI] G5-04: trạng thái quét tệp chat. Tệp cũ (gửi trước bộ quét) để NULL nên vẫn hiện như trước; chỉ tin có tệp mới
--      có trạng thái quét.
-- [EN] G5-04: chat file scan state. Older files (sent before the scanner) stay NULL and keep showing; only messages
--      with a file carry a scan state.
ALTER TABLE "Message" ADD COLUMN "fileScan" "ScanStatus";

ALTER TABLE "Message"
  ADD CONSTRAINT "Message_fileScan_needs_file" CHECK ("fileScan" IS NULL OR "fileKey" IS NOT NULL);
