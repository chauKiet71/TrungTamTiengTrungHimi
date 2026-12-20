-- [VI] Push tin chat (G4-06): loại thông báo CHAT_MESSAGE, hàng đợi push ghi cuộc trò chuyện và tên người gửi đã che liên lạc (không có nội dung tin).
-- [EN] Chat pushes (G4-06): the CHAT_MESSAGE kind; the push queue records the conversation and the masked sender name (never the message text).

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'CHAT_MESSAGE';

-- AlterTable
ALTER TABLE "PushDelivery" ADD COLUMN     "conversationId" UUID,
ADD COLUMN     "senderName" VARCHAR(80);
