/**
 * [VI] Một route cho cả 4 vai trò: /chu-trung-tam, /giao-vu, /giao-vien, /hoc-vien. Đường dẫn khác trả 404.
 * [EN] One route for all 4 roles: /chu-trung-tam, /giao-vu, /giao-vien, /hoc-vien. Any other path returns 404.
 * @req 2A.2
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell, type RoleKey } from "@/components/app-shell";
import { ROLE_LABELS } from "@/lib/mock";
import { OwnerHome } from "@/roles/owner";
import { StaffHome } from "@/roles/staff";
import { TeacherHome } from "@/roles/teacher";
import { StudentHome } from "@/roles/student";

const SCREENS: Record<RoleKey, () => React.ReactNode> = {
  "chu-trung-tam": () => <OwnerHome />,
  "giao-vu": () => <StaffHome />,
  "giao-vien": () => <TeacherHome />,
  "hoc-vien": () => <StudentHome />,
};

// [VI] Đọc từ lib/mock (không phải file client) để server thấy được danh sách. [EN] Read from lib/mock (not a client file) so the server sees the list.
const isRole = (r: string): r is RoleKey => r in ROLE_LABELS;

export function generateStaticParams() {
  return (Object.keys(ROLE_LABELS) as RoleKey[]).map((role) => ({ role }));
}

export async function generateMetadata({ params }: PageProps<"/[role]">): Promise<Metadata> {
  const { role } = await params;
  return { title: isRole(role) ? `${ROLE_LABELS[role]} · G1-00` : "Không tìm thấy" };
}

async function RoleScreen({ params }: { params: PageProps<"/[role]">["params"] }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  return <AppShell role={role}>{SCREENS[role]()}</AppShell>;
}

// [VI] Đọc tham số URL bên trong <Suspense> để Next 16 chuyển trang tức thì. [EN] Read URL params inside <Suspense> so Next 16 navigates instantly.
export default function RolePage({ params }: PageProps<"/[role]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" aria-busy="true" />}>
      <RoleScreen params={params} />
    </Suspense>
  );
}
