#!/usr/bin/env node
/**
 * [VI] Lệnh `pnpm check:comments`: kiểm chú thích song ngữ trên toàn repo, in lỗi dạng
 *      `đường/dẫn:dòng thông báo`, thoát mã 1 nếu có lỗi. Chạy trong CI và pre-commit.
 * [EN] The `pnpm check:comments` command: checks bilingual comments across the repo, prints
 *      `path:line message`, exits with code 1 on any issue. Runs in CI and pre-commit.
 * @req 11
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listCheckedFiles } from "./files.ts";
import { checkSource } from "./rules.ts";

const root = process.cwd();
const files = listCheckedFiles(root);
let total = 0;

for (const file of files) {
  const issues = checkSource(file, readFileSync(join(root, file), "utf8"));
  for (const issue of issues) {
    console.error(`${file}:${String(issue.line)} ${issue.message}`);
  }
  total += issues.length;
}

if (total > 0) {
  console.error(
    `\n✗ ${String(total)} lỗi chú thích song ngữ trong ${String(files.length)} file / ${String(total)} bilingual comment issue(s) in ${String(files.length)} files`,
  );
  process.exit(1);
}
console.info(
  `✓ ${String(files.length)} file đạt chú thích song ngữ / files pass the bilingual comment check`,
);
