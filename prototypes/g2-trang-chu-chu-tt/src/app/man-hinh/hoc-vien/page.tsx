/** [VI] Bản mẫu màn "Danh sách học viên". [EN] Prototype screen: hoc-vien. */
import { ScreenBar } from "@/components/shell";
import { HocVien } from "@/screens/students";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <HocVien />
    </>
  );
}
