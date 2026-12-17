/**
 * [VI] Các module nghiệp vụ. Mỗi module có schema, service, repo, policy, events, views (kế hoạch mục 1.3).
 *      App import từng module qua đường dẫn con, ví dụ `@ttt/domain/accounts`, để chỉ nạp module cần dùng.
 * [EN] Business modules. Each has schema, service, repo, policy, events, views (plan section 1.3).
 *      Apps import each module through a subpath such as `@ttt/domain/accounts`, loading only what they use.
 * @req 3, 4
 */

// [VI] Gốc gói không export gì; xem trường "exports" trong package.json. / [EN] The package root exports nothing; see "exports" in package.json.
export {};
