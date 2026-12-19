/** [VI] Bản mẫu màn "Thời khóa biểu tuần" (chưa có code). [EN] Prototype screen (not built yet): thoi-khoa-bieu. */
import { ScreenBar } from "@/components/shell";
import { ThoiKhoaBieu } from "@/screens/schedule";

export default function Page() {
  return (
    <>
      <ScreenBar />
      <ThoiKhoaBieu />
    </>
  );
}
