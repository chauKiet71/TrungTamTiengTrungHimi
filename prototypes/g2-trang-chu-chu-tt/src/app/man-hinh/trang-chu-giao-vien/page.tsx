/** [VI] Bản mẫu màn "Trang chủ Giáo viên". [EN] Prototype screen: trang-chu-giao-vien. */
import { ScreenBar } from "@/components/shell";
import { TrangChuGiaoVien } from "@/screens/homes";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <TrangChuGiaoVien />
    </>
  );
}
