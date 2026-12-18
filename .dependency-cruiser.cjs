/**
 * [VI] Luật ranh giới kiểm bằng máy (ADR-0002 mục 6): chiều phụ thuộc giữa package, module chỉ
 *      dùng API công khai của nhau, gọi theo tầng, repo chỉ từ service, Prisma chỉ trong repo/kernel/audit,
 *      không có vòng phụ thuộc. Chạy: `pnpm check:deps` (CI và pre-commit).
 * [EN] Machine-checked boundaries (ADR-0002 section 6): package dependency direction, modules use only
 *      each other's public API, calls follow tiers, repos only from services, Prisma only in
 *      repo/kernel/audit, no cycles. Run: `pnpm check:deps` (CI and pre-commit).
 * @req 11
 */
const { tiers } = require("./packages/domain/module-tiers.json");

// [VI] Bảng ADR-0002 mục 1: gói → gói nội bộ được import. / [EN] ADR-0002 table 1: package → allowed internal packages.
const ALLOWED = {
  "apps/web": ["domain", "shared", "ui"],
  "apps/realtime": ["domain", "shared"],
  "apps/worker": ["domain", "shared"],
  "packages/domain": ["policy", "audit", "crypto", "contact-guard", "shared", "db"],
  "packages/policy": ["shared"],
  "packages/audit": ["db", "shared"],
  "packages/crypto": ["shared"],
  "packages/db": [],
  "packages/contact-guard": [],
  "packages/shared": [],
  "packages/ui": ["shared"],
  "tooling/check-comments": [],
  // [VI] Test đầu-cuối tạo và dọn dữ liệu thử qua hàm nghiệp vụ. / [EN] E2E tests create and clean test data via domain functions.
  "tests/e2e": ["crypto", "db", "domain"],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

const packageRules = Object.entries(ALLOWED).map(([from, allowed]) => {
  const own = from.startsWith("packages/") ? [from.slice("packages/".length)] : [];
  const ok = [...own, ...allowed].map(esc).join("|");
  return {
    name: `package-direction:${from}`,
    comment: `${from} chỉ được import ${allowed.join(", ") || "(không gói nội bộ nào)"} / may only import those internal packages`,
    severity: "error",
    from: { path: `^${esc(from)}/` },
    to: {
      path: "^(apps|packages|tooling|tests)/",
      pathNot: [`^${esc(from)}/`, ...(ok ? [`^packages/(${ok})/`] : [])],
    },
  };
});

const tierRules = tiers.flatMap((modules, tier) => {
  const higherOrSame = tiers.slice(tier).flat();
  return modules.map((mod) => {
    const blocked = higherOrSame.filter((m) => m !== mod);
    return {
      name: `module-tier:${mod}`,
      comment: `${mod} (tầng ${tier}) chỉ gọi module tầng thấp hơn; phản ứng ngược dùng sự kiện / only calls lower tiers; use events upward`,
      severity: "error",
      from: { path: `^packages/domain/src/${mod}/` },
      to: { path: `^packages/domain/src/(${blocked.join("|")})/` },
    };
  });
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      comment: "Không có vòng phụ thuộc / no dependency cycles",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "module-public-api-only",
      comment:
        "Module chỉ import index.ts của module khác / modules import only each other's index.ts",
      severity: "error",
      from: { path: "^packages/domain/src/([^/]+)/" },
      to: {
        path: "^packages/domain/src/[^/]+/",
        pathNot: [
          "^packages/domain/src/$1/",
          "^packages/domain/src/[^/]+/index\\.ts$",
          "^packages/domain/src/kernel/",
        ],
      },
    },
    {
      name: "kernel-imports-no-module",
      comment: "Kernel không import module nào / the kernel imports no module",
      severity: "error",
      from: { path: "^packages/domain/src/kernel/" },
      to: { path: "^packages/domain/src/", pathNot: "^packages/domain/src/kernel/" },
    },
    {
      name: "repo-only-from-service",
      comment:
        "Chỉ file service (service.ts, *-service.ts) và test được gọi repo.ts / only service files (service.ts, *-service.ts) and tests may import repo.ts",
      severity: "error",
      from: {
        path: "^packages/domain/src/",
        pathNot: "/[a-z-]*service\\.ts$|/repo\\.ts$|\\.test\\.ts$",
      },
      to: { path: "^packages/domain/src/[^/]+/repo\\.ts$" },
    },
    {
      name: "db-only-in-repo-kernel-audit",
      comment:
        "Prisma chỉ dùng trong repo.ts, kernel và audit / Prisma only in repo.ts, kernel and audit",
      severity: "error",
      from: {
        path: "^(apps|packages|tooling)/",
        pathNot: "^packages/(db|audit)/|^packages/domain/src/(kernel/|[^/]+/repo\\.ts$)",
      },
      to: { path: "^packages/db/" },
    },
    ...packageRules,
    ...tierRules,
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // [VI] Bỏ qua code sinh tự động (Prisma client có vòng import nội bộ). / [EN] Skip generated code (the Prisma client has internal import cycles).
    exclude: { path: "(^|/)(\\.next|dist|\\.turbo|coverage|src/generated)/" },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"],
      mainFields: ["module", "main", "types"],
    },
  },
};
