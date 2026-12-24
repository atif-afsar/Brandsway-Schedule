import { sendSchema } from "@/lib/approvals";
import { createLink } from "@/server/approvals";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(sendSchema, ({ input, member }) => createLink(member, input.posts));
