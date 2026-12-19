/** [VI] Bản mẫu màn "Không tìm thấy trang". [EN] Prototype screen: khong-tim-thay. */
import { ScreenBar } from "@/components/shell";
import { KhongTimThay } from "@/screens/khong-tim-thay";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <KhongTimThay />
    </>
  );
}
