/** [VI] Bản mẫu màn "Sửa hồ sơ học viên". [EN] Prototype screen: sua-hoc-vien. */
import { ScreenBar } from "@/components/shell";
import { SuaHocVien } from "@/screens/students";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <SuaHocVien />
    </>
  );
}
