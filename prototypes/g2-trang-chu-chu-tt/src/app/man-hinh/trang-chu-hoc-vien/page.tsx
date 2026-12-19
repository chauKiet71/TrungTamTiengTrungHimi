/** [VI] Bản mẫu màn "Trang chủ Học viên". [EN] Prototype screen: trang-chu-hoc-vien. */
import { ScreenBar } from "@/components/shell";
import { TrangChuHocVien } from "@/screens/homes";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <TrangChuHocVien />
    </>
  );
}
