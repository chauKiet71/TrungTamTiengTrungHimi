/** [VI] Bản mẫu màn "Hồ sơ giáo viên của tôi". [EN] Prototype screen: ho-so-cua-toi. */
import { ScreenBar } from "@/components/shell";
import { HoSoCuaToi } from "@/screens/teachers";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <HoSoCuaToi />
    </>
  );
}
