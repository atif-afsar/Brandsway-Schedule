export const ROLES = ["owner", "manager", "hr", "creator"] as const;
export type Role = (typeof ROLES)[number];

/** The two kinds of login the agency uses: Owner, and Employee ("manager" in the database). The other roles are no longer given out. */
export const LOGINS = ["owner", "manager"] as const satisfies readonly Role[];

export type Member = {
  id: string;
  fullName: string;
  jobTitle: string | null;
  email: string;
  roles: Role[];
  agencyName: string;
};

export const PAGES = {
  dashboard: { href: "/dashboard", roles: ["owner"] },
  content: { href: "/content", roles: ["owner", "manager"] },
  tasks: { href: "/my-tasks", roles: ["owner", "creator", "manager"] },
  clients: { href: "/clients", roles: ["owner", "manager", "hr"] },
  payments: { href: "/payments", roles: ["owner", "hr"] },
  import: { href: "/import", roles: ["owner", "manager", "hr"] },
  team: { href: "/team", roles: ["owner"] },
} as const satisfies Record<string, { href: string; roles: readonly Role[] }>;

/** Owner and HR only. The database enforces the same rule. */
export const canSeeMoney = (roles: readonly Role[]) => roles.includes("owner") || roles.includes("hr");

/** Can plan, assign and approve any post. Creators work only on their own. */
export const managesPosts = (roles: readonly Role[]) => roles.includes("owner") || roles.includes("manager");

export type PageKey = keyof typeof PAGES;

export function canOpen(roles: readonly Role[], page: PageKey): boolean {
  return (PAGES[page].roles as readonly Role[]).some((role) => roles.includes(role));
}

/** The menu. Import is opened from Clients, and owners follow work on Content, so both stay out of it. */
export function pagesFor(roles: readonly Role[]): PageKey[] {
  const hidden: PageKey[] = roles.includes("owner") ? ["import", "tasks"] : ["import"];
  return (Object.keys(PAGES) as PageKey[]).filter((page) => canOpen(roles, page) && !hidden.includes(page));
}

/** Where each person lands after signing in. */
export function homeFor(roles: readonly Role[]): string {
  if (roles.includes("owner")) return PAGES.dashboard.href;
  if (roles.includes("manager")) return PAGES.content.href;
  if (roles.includes("hr")) return PAGES.clients.href;
  return PAGES.tasks.href;
}
