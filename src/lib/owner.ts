/**
 * 本地单工作室占位 owner。
 * - 无 Supabase 凭据（SQLite 回退）：使用本常量
 * - 有凭据：`withStudioDb` / `studioApi` 使用 `auth.uid()`，不再用本常量写云端
 */
export const LOCAL_OWNER_ID = "local-studio";
