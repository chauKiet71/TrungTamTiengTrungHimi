/** [VI] Bản mẫu màn "Điều khoản sử dụng". [EN] Prototype screen: dieu-khoan. */
import { ScreenBar } from "@/components/shell";
import { DieuKhoan } from "@/screens/auth";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <DieuKhoan />
    </>
  );
}
