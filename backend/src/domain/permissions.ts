export type StaffRole = "OWNER" | "MANAGER" | "RECEPTION";

export const STAFF_ROLES: StaffRole[] = ["OWNER", "MANAGER", "RECEPTION"];

/**
 * What each arena profile may do. Checked on the server for every request;
 * the panel only hides what the profile cannot use.
 */
export const PERMISSIONS = {
  "revenue.view": ["OWNER", "MANAGER"],
  "bookings.manage": ["OWNER", "MANAGER", "RECEPTION"],
  "courts.manage": ["OWNER", "MANAGER"],
  "products.manage": ["OWNER", "MANAGER"],
  "rachas.manage": ["OWNER", "MANAGER", "RECEPTION"],
  "customers.manage": ["OWNER", "MANAGER", "RECEPTION"],
  "customers.privacy": ["OWNER", "MANAGER"],
  "users.manage": ["OWNER"],
  "audit.view": ["OWNER", "MANAGER"],
  "finance.manage": ["OWNER", "MANAGER"],
  "cash.operate": ["OWNER", "MANAGER", "RECEPTION"],
  "settings.manage": ["OWNER", "MANAGER"],
  /** Create or end classes, teachers and tournaments. Day-to-day use only needs bookings.manage. */
  "events.manage": ["OWNER", "MANAGER"],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: string | undefined, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role ?? "");
}

export function permissionsFor(role: string): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(role, p));
}
