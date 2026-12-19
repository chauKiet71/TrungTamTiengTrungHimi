/** [VI] Bản mẫu màn "Hồ sơ học viên". [EN] Prototype screen: ho-so-hoc-vien. */
import { ScreenBar } from "@/components/shell";
import { HoSoHocVien } from "@/screens/students";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <HoSoHocVien />
    </>
  );
}
