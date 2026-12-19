-- [VI] G2-19: thêm hai loại thông báo trong tài khoản: lớp đổi lịch (buổi dời vì nghỉ lễ) và có ngày nghỉ mới.
-- [EN] G2-19: two new in-app notification kinds: a class schedule change (session moved for a holiday) and a new day off.
ALTER TYPE "NotificationKind" ADD VALUE 'SCHEDULE_CHANGED' BEFORE 'GENERAL';
ALTER TYPE "NotificationKind" ADD VALUE 'HOLIDAY_ADDED' BEFORE 'GENERAL';
