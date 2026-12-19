/** [VI] Bản mẫu màn "Tạo tài khoản". [EN] Prototype screen: tao-tai-khoan. */
import { ScreenBar } from "@/components/shell";
import { TaoTaiKhoan } from "@/screens/accounts";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <TaoTaiKhoan />
    </>
  );
}
