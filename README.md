# Hệ thống quản lý nội bộ trung tâm tiếng Trung

Monorepo pnpm + Turborepo. Tài liệu chính:

- [Yêu cầu](docs/requirements.md)
- [Kế hoạch triển khai](docs/implementation-plan.md)
- [Quyết định kiến trúc (ADR)](docs/adr/README.md)
- [Bản mẫu giao diện đã chọn (hướng A "Mực & Son")](prototypes/g1-00-giao-dien/README.md)

## Cần cài

- Node.js 24 (xem `.nvmrc`)
- pnpm 10 (`corepack enable` hoặc cài riêng)

## Lệnh thường dùng

| Lệnh                                                        | Làm gì                                                                 |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm install`                                              | Cài thư viện, gắn git hook pre-commit                                  |
| `pnpm dev`                                                  | Chạy web (cổng 3000), realtime (3001), worker cùng lúc                 |
| `pnpm verify`                                               | Chạy đủ cổng chất lượng: chú thích, định dạng, lint, kiểu, test, build |
| `pnpm check:comments`                                       | Kiểm chú thích song ngữ `[VI]` + `[EN]` (ADR 0004)                     |
| `pnpm check:deps`                                           | Kiểm ranh giới gói và module, tầng, vòng phụ thuộc (ADR 0002)          |
| `pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build` | Từng bước riêng                                                        |
| `pnpm format`                                               | Định dạng lại mã bằng Prettier                                         |

## Cấu trúc

```
apps/
  web/        Next.js: trang, API, server action
  realtime/   Socket.IO (chat), hiện mới có /healthz
  worker/     Hàng đợi và tác vụ định kỳ
packages/
  shared/     Kiểu, hằng số, mã lỗi dùng chung (không phụ thuộc gói nội bộ nào)
  policy/     Phân quyền can(actor, action, resource)      (G1-06)
  contact-guard/  Che thông tin liên lạc                   (G3-01..03)
  audit/      Audit log chỉ ghi thêm                        (G1-05)
  crypto/     Mã hóa bản gốc tin nhắn                       (G3-04)
  domain/     Các module nghiệp vụ                          (G2 trở đi)
  db/         Prisma schema, migration, seed                (G1-04)
  ui/         Design system hướng A                         (G1-12)
tooling/
  check-comments/  Công cụ kiểm chú thích song ngữ
prototypes/   Bản mẫu, đứng ngoài workspace
```

Gói nội bộ (`@ttt/*`) xuất thẳng mã TypeScript nguồn. Next.js tự biên dịch. `realtime` và `worker` được tsup gộp thành một file khi build.

## Quy ước

- Mọi file trong `apps/<tên>/src`, `packages/<tên>/src`, `tooling/<tên>/src` (trừ test) mở đầu bằng khối chú thích `[VI]` rồi `[EN]` và `@req <mục yêu cầu>`. Mỗi hàm, lớp, component được export có JSDoc song ngữ riêng. Commit sẽ bị chặn nếu thiếu.
- Tên test viết tiếng Anh, tiêu đề `describe` viết song ngữ.
- TypeScript ghim ở 6.0 vì `typescript-eslint` chưa hỗ trợ TypeScript 7.
