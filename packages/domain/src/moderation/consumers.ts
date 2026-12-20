/**
 * [VI] Consumer sự kiện của moderation (G5-04, ADR-0003):
 *      - `moderation.scanProfilePhoto` nghe `profilePhoto.submitted`: ảnh còn chờ quét thì tạo yêu cầu quét
 *        (subjectType `profilePhoto`). Ảnh đã bị thay/gỡ trước khi consumer chạy thì bỏ qua.
 *      Idempotent: mỗi đối tượng chỉ có một yêu cầu quét (unique), chạy lại không tạo thêm.
 * [EN] Moderation event consumers (G5-04, ADR-0003):
 *      - `moderation.scanProfilePhoto` listens to `profilePhoto.submitted`: a photo still waiting for its scan gets a
 *        scan request (subjectType `profilePhoto`). A photo replaced/removed before the consumer runs is skipped.
 *      Idempotent: each subject has a single scan request (unique), so a rerun adds nothing.
 * @req 6.1, 6.3.6
 * @see ADR-0003
 */
import { photoScanSource } from "../accounts";
import { defineConsumer } from "../kernel/consumers";
import { requestScan } from "./scan-service";

/** [VI] Ảnh đại diện mới: xếp vào hàng quét. / [EN] New avatar: queue it for scanning. */
export const scanProfilePhotoConsumer = defineConsumer({
  name: "moderation.scanProfilePhoto",
  type: "profilePhoto.submitted",
  version: 1,
  handle: async (tx, event) => {
    const source = await photoScanSource(tx, event.payload.photoId);
    if (!source) return;
    await requestScan(tx, {
      subjectType: "profilePhoto",
      subjectId: event.payload.photoId,
      fileKey: source.fileKey,
      contentType: source.contentType,
    });
  },
});

/**
 * [VI] Các consumer của moderation, worker gom vào registry. / [EN] Moderation consumers, listed by the worker
 *      registry.
 * @see ADR-0003
 */
export const MODERATION_CONSUMERS = [scanProfilePhotoConsumer] as const;
