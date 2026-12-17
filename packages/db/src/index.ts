/**
 * [VI] Cổng duy nhất vào cơ sở dữ liệu: tạo client, kiểu `ModuleDb<M>` giới hạn model theo module,
 *      enum và kiểu model sinh từ Prisma. Chỉ `packages/domain` (repo, kernel) và `packages/audit` được import gói này.
 * [EN] The single entry to the database: client factory, `ModuleDb<M>` scoping models per module,
 *      and Prisma-generated enums and model types. Only `packages/domain` (repos, kernel) and `packages/audit` may import it.
 * @req 2, 3A, 3M
 * @see ADR-0002
 */
export { createDbClient, type DbClient, type DbClientOptions } from "./client";
export { loadRootEnv } from "./env";
export {
  DOMAIN_MODULES,
  modelOwner,
  type DomainModule,
  type ModelOwner,
  type ModelsOf,
  type ModuleDb,
} from "./model-owner";
export { Prisma } from "./generated/prisma/client";
export * from "./generated/prisma/enums";
export type * from "./generated/prisma/models";
