import { asVisitor } from "@/server/db";
import { readImage } from "@/server/files";
import { isId } from "@/server/http";
import { overLimit } from "@/server/limit";
import { hashToken } from "@/server/passwords";

export async function GET(request: Request, { params }: RouteContext<"/a/[token]/preview/[post]">) {
  const { token, post } = await params;
  if (overLimit(`preview:${request.headers.get("x-real-ip")}`, 300)) return new Response(null, { status: 429 });
  const [found] = isId(post)
    ? await asVisitor((db) => db<{ name: string | null }>("select app.approval_preview($1, $2) as name", [hashToken(token), post]))
    : [];
  if (!found?.name) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await readImage(found.name)), {
    // Kept only briefly, so turning a link off also hides its pictures.
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=300" },
  });
}
