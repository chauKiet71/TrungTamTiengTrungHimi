/** [VI] Bản mẫu màn "Danh sách giáo viên". [EN] Prototype screen: giao-vien. */
import { ScreenBar } from "@/components/shell";
import { GiaoVien } from "@/screens/teachers";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <GiaoVien />
    </>
  );
}
