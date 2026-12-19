/** [VI] Bản mẫu màn "Đăng nhập". [EN] Prototype screen: dang-nhap. */
import { ScreenBar } from "@/components/shell";
import { DangNhap } from "@/screens/auth";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <DangNhap />
    </>
  );
}
