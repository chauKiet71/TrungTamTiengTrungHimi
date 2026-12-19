/** [VI] Bản mẫu màn "Nhập mã xác thực hai lớp". [EN] Prototype screen: nhap-ma-2fa. */
import { ScreenBar } from "@/components/shell";
import { NhapMa2fa } from "@/screens/auth";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <NhapMa2fa />
    </>
  );
}
