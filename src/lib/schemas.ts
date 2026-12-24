import { z } from "zod";
import { ROLES, type Role } from "./roles";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .nullish()
    .transform((value) => value || null);

const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a full email, like name@example.com"));
export const PASSWORD_MIN = 10;
const newPassword = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(200, "Use 200 characters or fewer");

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(200) });
export const joinSchema = z.object({ token: z.string().max(100), password: newPassword });
export const passwordSchema = z.object({
  current: z.string().min(1, "Enter your current password").max(200),
  password: newPassword,
});

export const memberSchema = z.object({
  fullName: z.string().trim().min(1, "Enter their name").max(120, "Keep this under 120 characters"),
  email,
  jobTitle: optional(80),
  phone: optional(20).refine((value) => !value || /^\+?[\d\s()-]{8,20}$/.test(value), "Enter a valid phone number"),
  roles: z
    .array(z.enum(ROLES))
    .min(1, "Choose at least one role")
    .transform((roles) => [...new Set(roles)]),
});
export const activeSchema = z.object({ active: z.boolean() });

export type TeamMember = {
  id: string;
  fullName: string;
  email: string;
  jobTitle: string | null;
  phone: string | null;
  isActive: boolean;
  hasJoined: boolean;
  linkExpiresAt: string | null;
  roles: Role[];
};
