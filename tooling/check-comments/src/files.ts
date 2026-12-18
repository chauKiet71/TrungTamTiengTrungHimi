/**
 * [VI] Tìm file cần kiểm chú thích: mọi .ts/.tsx trong apps/<tên>/src, packages/<tên>/src, tooling/<tên>/src,
 *      tests/<tên>/src, trừ file test, file khai báo kiểu và thư mục sinh tự động.
 * [EN] Find files subject to the comment check: every .ts/.tsx under apps/<name>/src, packages/<name>/src,
 *      tooling/<name>/src, tests/<name>/src, except tests, type declarations and generated folders.
 * @req 11
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT_GROUPS = ["apps", "packages", "tooling", "tests"];
const SKIP_DIRS = new Set(["node_modules", "generated", "__generated__", ".next", "dist"]);

/**
 * [VI] File này có thuộc diện kiểm không (theo tên). / [EN] Whether a file name is subject to the check.
 * @req 11
 */
export function isCheckedFile(path: string): boolean {
  if (!/\.(ts|tsx|mts|cts)$/.test(path)) return false;
  if (/\.d\.(ts|mts|cts)$/.test(path)) return false;
  if (/\.(test|spec)\.(ts|tsx|mts|cts)$/.test(path)) return false;
  return !path.split(/[\\/]/).some((part) => SKIP_DIRS.has(part));
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full, out);
    } else if (isCheckedFile(full)) {
      out.push(full);
    }
  }
}

/**
 * [VI] Liệt kê file cần kiểm, đường dẫn tương đối theo gốc repo, dấu `/`, sắp xếp ổn định.
 * [EN] List files to check, relative to the repo root, with `/` separators, in stable order.
 * @req 11
 */
export function listCheckedFiles(root: string): string[] {
  const out: string[] = [];
  for (const group of ROOT_GROUPS) {
    const groupDir = join(root, group);
    if (!exists(groupDir)) continue;
    for (const pkg of readdirSync(groupDir)) {
      const src = join(groupDir, pkg, "src");
      if (exists(src)) walk(src, out);
    }
  }
  return out.map((file) => relative(root, file).split(sep).join("/")).sort();
}

function exists(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
