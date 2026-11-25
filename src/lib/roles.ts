export type UserRole = "student" | "admin" | "super_admin";

// -----------------------------------------------------------------------------
// Role Normalization Helpers: handle 'admin', 'super_admin', 'superadmin' case-insensitively
// -----------------------------------------------------------------------------
export const normalizeRole = (
  rawRole: string | null | undefined
): UserRole => {
  if (!rawRole) return "student";
  const clean = rawRole.toLowerCase().trim().replace(/[\s_-]/g, "");
  if (clean === "superadmin") return "super_admin";
  if (clean === "admin") return "admin";
  return "student";
};

export const isUserAdmin = (rawRole: string | null | undefined): boolean => {
  if (!rawRole) return false;
  const clean = rawRole.toLowerCase().trim().replace(/[\s_-]/g, "");
  return clean === "admin" || clean === "superadmin";
};
