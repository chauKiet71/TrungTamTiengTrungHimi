-- [VI] G2-21: loại giảm "Tất toán khi rời lớp" để thu nhỏ khoản thu cũ về phần đã học khi chuyển lớp, bảo lưu, nghỉ học.
--      Chỉ hệ thống ghi; Giáo vụ không chọn được trong ô giảm giá.
-- [EN] G2-21: the "settlement" discount kind shrinks the old charge to what was used on transfer, reservation or
--      withdrawal. System-written only; staff cannot pick it in the discount form.
ALTER TYPE "DiscountKind" ADD VALUE 'SETTLEMENT';
