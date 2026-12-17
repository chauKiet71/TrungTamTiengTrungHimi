# ADR-0004: Chú thích song ngữ và `pnpm check:comments`

- Trạng thái: Đã duyệt (17/12/2026)
- Ngày: 17/12/2026
- Người soạn: ecc:architect
- Người duyệt: Chủ TT
- Liên quan: plan 2, 6 (cổng chất lượng), G1-02

## Bối cảnh
- Requirement viết bằng tiếng Việt, thuật ngữ nghiệp vụ cũng tiếng Việt (khoản thu, đợt, bảo lưu, Giáo vụ).
- Người duyệt và Chủ TT đọc tiếng Việt. Sub-agent, thư viện và người tham gia sau này đọc tiếng Anh nhanh hơn.
- Luật nghiệp vụ không hiển nhiên phải tra ngược được về mục yêu cầu, vì tiêu chí nghiệm thu bám theo mục (13).

## Quyết định

### 1. Quy ước
- Mỗi chú thích có `[VI]` trước, `[EN]` sau. `[VI]` viết đủ dấu. `[EN]` cùng nghĩa, không cần dịch từng chữ.
- `@req` trỏ về mục của requirements.md. Nhiều mục thì cách nhau bằng dấu phẩy: `@req 4N, 7`. Không ghi khoảng (`I.1–I.4`), phải liệt kê từng mục. Muốn trỏ tới plan hoặc ADR thì dùng `@see docs/adr/0003-su-kien-outbox.md`.
- Dạng hợp lệ của `@req`: `3A`…`3M`, `4N`, `4O`, `4P`, chữ đơn `Q`…`U`, `I.1`…`I.5`, số và số có chấm (`5`, `6.3.4`, `8.1`, `9.1`, `13`, `14.1`).
- Đầu file module:
```ts
/**
 * [VI] Kết bạn: chỉ gửi lời mời khi hai người đang chung ít nhất một lớp. GV↔GV bị cấm.
 * [EN] Friendships: an invite is allowed only when both users share an active class. Teacher↔teacher is forbidden.
 * @req 4N, 7
 */
```
- Mỗi hàm export:
```ts
/**
 * [VI] Che số điện thoại: giữ 3 số đầu, 8 sao cố định, 2 số cuối.
 * [EN] Mask a phone number: keep the first 3 digits, 8 fixed stars, the last 2 digits.
 * @req 6.1
 */
export function maskPhone(digits: string): string { ... }
```
- Luật không hiển nhiên ở giữa hàm: `// [VI] ... / [EN] ...` trên một dòng.
- Test: tên `it`/`test` viết tiếng Anh. Tiêu đề `describe` viết song ngữ theo dạng `'<VI> / <EN>'`, ví dụ `describe('Che số điện thoại / Phone masking', ...)`.
- Thuật ngữ dịch thống nhất: Chủ TT = center owner, Giáo vụ = academic staff, GV = teacher, HV = student, khoản thu = charge, đợt = installment, khoản đóng = tuition payment, sổ số dư = balance ledger, buổi = session, lớp = class, khóa học = course, bảo lưu = reservation, học bù = makeup.

### 2. `pnpm check:comments` kiểm gì
**Phạm vi:** mọi file `.ts`/`.tsx` nằm trong `apps/*/src/**`, `packages/*/src/**` và `tooling/*/src/**`.

**Loại trừ:** `*.test.ts(x)`, `*.spec.ts(x)`, `*.d.ts`, thư mục `generated/`, file có dấu `@generated` ở dòng đầu, file ngoài `src/` (config, migration, `tests/`).

**Luật 1, đầu file:** trước lệnh `import` hoặc câu lệnh đầu tiên phải có một khối `/** ... */`. Khối này được đứng trước hoặc sau `'use client'` / `'use server'` và sau shebang. Khối phải có:
- một dòng bắt đầu bằng `[VI]`, có ít nhất 10 ký tự không phải khoảng trắng;
- sau đó một dòng bắt đầu bằng `[EN]`, cũng có ít nhất 10 ký tự;
- `@req` với ít nhất một mục đúng dạng ở mục 1.

**Luật 2, mỗi thứ được export:** ngay phía trên phải có JSDoc chứa `[VI]` rồi đến `[EN]` (theo đúng thứ tự). Áp dụng cho:
- `export function`, `export async function`, `export default function`;
- `export class`, `export abstract class`, `export default class`;
- `export const x = ` + arrow function hoặc `function`, kể cả `async`;
- `export const x = f(...)` khi đối số đầu của `f` là arrow function hoặc `function` (bắt được `memo`, `forwardRef`, `cache`);
- React component và các file đặc biệt của Next.js (`page.tsx`, `layout.tsx`, `route.ts`) cũng tính.
- Hàm có overload: chỉ cần JSDoc ở khai báo đầu tiên (chữ ký overload đầu tiên).

**Luật 3:** `@req` ở JSDoc của hàm không bắt buộc. Nếu có thì phải đúng dạng. Hàm hiện thực một luật nghiệp vụ cụ thể thì nên có `@req`. Người duyệt kiểm phần này.

**Không kiểm:** `type`, `interface`, `enum`, re-export (`export { x } from`), `export const` không phải hàm (Zod schema, hằng số), method trong class, chú thích dòng, tiêu đề `describe`. Các phần này do người duyệt (`ecc:typescript-reviewer`) kiểm.

**Cách chạy:**
- `tooling/check-comments` dùng TypeScript compiler API (`ts.createSourceFile`, chỉ parse, không type check) nên chạy nhanh.
- Lỗi in dạng `đường/dẫn.ts:12  thiếu [EN] ở export maskPhone`. Có lỗi thì exit code 1.
- Chạy ở pre-commit và ở CI, cả hai đều quét toàn repo (dưới 1 giây, không cần lint-staged). Đây là một bước của cổng chất lượng (plan 6).
- Có test riêng cho script bằng file mẫu đúng và sai.

## Phương án đã cân nhắc
- **Chỉ tiếng Anh:** người duyệt và Chủ TT khó đối chiếu với requirement, thuật ngữ nghiệp vụ bị dịch lệch. Loại.
- **Chỉ tiếng Việt:** sub-agent và người mới đọc chậm hơn, khó tìm theo thuật ngữ tiếng Anh. Loại.
- **ESLint (`eslint-plugin-jsdoc` `require-jsdoc` + rule tự viết):** buộc được có JSDoc, nhưng kiểm `[VI]`/`[EN]`/`@req` vẫn phải tự viết rule. Script riêng đơn giản hơn, thông báo lỗi bằng tiếng Việt, chạy độc lập với lint. Chọn script như plan 2.
- **Tài liệu tách riêng khỏi code:** dễ lệch với code. Loại.

## Hệ quả
- Tốt: mỗi luật nghiệp vụ tra ngược được về mục yêu cầu. Người đọc dùng được ngôn ngữ nào cũng được.
- Phải chịu: phải viết chú thích hai lần, và bản `[VI]` với bản `[EN]` có thể lệch nhau. Script chỉ kiểm có mặt, không kiểm chất lượng. Người duyệt phải đọc cả hai.
- Phạm vi rộng hơn bản đầu của plan 2: kiểm mọi `packages/*/src` (kể cả `audit`, `crypto`, `db`, `shared`, `ui`) và `tooling/*/src`. Plan 2 đã sửa theo.
