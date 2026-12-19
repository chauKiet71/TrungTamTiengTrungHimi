/** [VI] Bản mẫu màn "Danh sách tài khoản". [EN] Prototype screen: tai-khoan. */
import { ScreenBar } from "@/components/shell";
import { TaiKhoan } from "@/screens/accounts";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <TaiKhoan />
    </>
  );
}
