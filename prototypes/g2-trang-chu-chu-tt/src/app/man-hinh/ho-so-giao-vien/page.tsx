/** [VI] Bản mẫu màn "Hồ sơ giáo viên". [EN] Prototype screen: ho-so-giao-vien. */
import { ScreenBar } from "@/components/shell";
import { HoSoGiaoVien } from "@/screens/teachers";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <HoSoGiaoVien />
    </>
  );
}
