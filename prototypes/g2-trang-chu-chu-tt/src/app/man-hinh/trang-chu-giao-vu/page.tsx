/** [VI] Bản mẫu màn "Trang chủ Giáo vụ". [EN] Prototype screen: trang-chu-giao-vu. */
import { ScreenBar } from "@/components/shell";
import { TrangChuGiaoVu } from "@/screens/homes";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <TrangChuGiaoVu />
    </>
  );
}
