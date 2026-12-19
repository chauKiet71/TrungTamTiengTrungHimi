-- [VI] G2-13: ràng buộc cho thông báo trong tài khoản. Tiêu đề và nội dung không rỗng; đường dẫn chỉ là đường dẫn
--      trong app (bắt đầu bằng một dấu "/", không phải "//") để thông báo không mở được trang ngoài.
-- [EN] G2-13: constraints for in-app notifications. Title and body are never blank; the link is an in-app path only
--      (one leading "/", never "//") so a notification cannot open an outside site.
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_title_chk" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "Notification_body_chk" CHECK (length(btrim("body")) > 0),
  ADD CONSTRAINT "Notification_href_chk" CHECK ("href" IS NULL OR "href" ~ '^/([^/].*)?$');

-- [VI] Đếm nhanh thông báo chưa đọc của một người. / [EN] Fast unread count per user.
CREATE INDEX "Notification_unread_idx" ON "Notification"("userId") WHERE "readAt" IS NULL;
