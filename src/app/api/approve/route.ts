import { answerSchema } from "@/lib/approvals";
import { asVisitor } from "@/server/db";
import { visitorRoute } from "@/server/http";
import { limit } from "@/server/limit";
import { hashToken } from "@/server/passwords";

/** A client's answer. The secret is in the body, so it never reaches the server's request log. */
export const POST = visitorRoute(answerSchema, async ({ input, ip }) => {
  limit(`answer:${ip}`, 60);
  await asVisitor(async (db) => {
    // Several answers count together or not at all. A fixed order avoids two requests blocking each other.
    for (const post of [...new Set(input.posts)].sort())
      await db("select app.approval_answer($1, $2, $3, $4, $5)", [hashToken(input.token), post, input.decision, input.name, input.comment]);
  });
});
