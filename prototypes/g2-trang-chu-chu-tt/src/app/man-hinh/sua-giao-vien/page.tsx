/** [VI] Bản mẫu màn "Sửa hồ sơ giáo viên". [EN] Prototype screen: sua-giao-vien. */
import { ScreenBar } from "@/components/shell";
import { SuaGiaoVien } from "@/screens/teachers";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <SuaGiaoVien />
    </>
  );
}
