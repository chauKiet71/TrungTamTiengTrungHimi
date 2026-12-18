# Hệ thống quản lý nội bộ trung tâm tiếng Trung

Monorepo pnpm + Turborepo. Tài liệu chính:

- [Yêu cầu](docs/requirements.md)
- [Kế hoạch triển khai](docs/implementation-plan.md)
- [Quyết định kiến trúc (ADR)](docs/adr/README.md)
- [Bản mẫu giao diện đã chọn (hướng A "Mực & Son")](prototypes/g1-00-giao-dien/README.md)

## Cần cài

- Node.js 24 (xem `.nvmrc`)
- pnpm 10 (`corepack enable` hoặc cài riêng)
- Docker Desktop (Postgres, Redis, kho file S3, Caddy)

## Chạy lần đầu

```bash
cp .env.example .env      # mật khẩu trong file mẫu chỉ dùng cho máy dev
pnpm install
pnpm infra:up             # Postgres 54329, Redis 63799, kho file 59000 (console 59001), Caddy 8088
pnpm db:migrate           # tạo bảng (bằng tài khoản chủ schema)
pnpm db:roles             # bật đăng nhập cho ttt_app và retention_owner
pnpm db:seed              # 5 tài khoản mẫu đủ 4 vai trò, mật khẩu là SEED_PASSWORD trong .env
pnpm dev
```

Tài khoản mẫu: `chutt` (Chủ TT), `giaovu` (Giáo vụ), `gv.lan` (GV), `hv.minh` (HV), `hv.an` (HV 15 tuổi, chờ phụ huynh đồng ý).
Cổng máy dev khác cổng mặc định để không đụng dự án khác. Đổi trong `.env` nếu cần.

Ba tài khoản DB (G1-05): `ttt` chỉ để chạy migration, app dùng `ttt_app` (với audit log chỉ được thêm và đọc), `retention_owner` chỉ gọi được hàm dọn audit log quá 12 tháng.

## Lệnh thường dùng

| Lệnh                                                        | Làm gì                                                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| `pnpm install`                                              | Cài thư viện, gắn git hook pre-commit                                    |
| `pnpm dev`                                                  | Chạy web (cổng 3000), realtime (3001), worker cùng lúc                   |
| `pnpm verify`                                               | Chạy đủ cổng chất lượng: chú thích, định dạng, lint, kiểu, test, build   |
| `pnpm check:comments`                                       | Kiểm chú thích song ngữ `[VI]` + `[EN]` (ADR 0004)                       |
| `pnpm check:deps`                                           | Kiểm ranh giới gói và module, tầng, vòng phụ thuộc (ADR 0002)            |
| `pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build` | Từng bước riêng                                                          |
| `pnpm format`                                               | Định dạng lại mã bằng Prettier                                           |
| `pnpm infra:up` / `pnpm infra:down`                         | Bật / tắt hạ tầng Docker (`compose.yaml`)                                |
| `pnpm db:migrate`                                           | Tạo migration mới khi sửa schema và áp vào DB dev                        |
| `pnpm db:deploy`                                            | Chỉ áp migration có sẵn (CI, VPS)                                        |
| `pnpm db:roles`                                             | Đặt mật khẩu cho tài khoản DB `ttt_app` và `retention_owner` (G1-05)     |
| `pnpm db:seed`                                              | Nạp dữ liệu mẫu, chạy lại không tạo trùng                                |
| `pnpm test:int`                                             | Test tích hợp với Postgres thật (cần `infra:up`)                         |
| `pnpm test:e2e`                                             | Test đầu-cuối Playwright (cần `infra:up`, `db:seed`), tự xóa dữ liệu thử |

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
  db/         Prisma schema, migration, seed, ModuleDb<M>   (G1-04)
  ui/         Design system hướng A                         (G1-12)
tooling/
  check-comments/  Công cụ kiểm chú thích song ngữ
tests/
  e2e/        Playwright: đăng nhập, đổi mật khẩu, 2FA, đồng ý PH  (G1-14)
infra/        Cấu hình Caddy (compose.yaml ở gốc)           (G1-03)
prototypes/   Bản mẫu, đứng ngoài workspace
```

Gói nội bộ (`@ttt/*`) xuất thẳng mã TypeScript nguồn. Next.js tự biên dịch. `realtime` và `worker` được tsup gộp thành một file khi build.

## Quy ước

- Mọi file trong `apps/<tên>/src`, `packages/<tên>/src`, `tooling/<tên>/src` (trừ test) mở đầu bằng khối chú thích `[VI]` rồi `[EN]` và `@req <mục yêu cầu>`. Mỗi hàm, lớp, component được export có JSDoc song ngữ riêng. Commit sẽ bị chặn nếu thiếu.
- Tên test viết tiếng Anh, tiêu đề `describe` viết song ngữ.
- TypeScript ghim ở 6.0 vì `typescript-eslint` chưa hỗ trợ TypeScript 7.
