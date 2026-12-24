import { MAX_IMAGE_BYTES } from "@/lib/clients";
import { asMember } from "@/server/db";
import { readImage, removeImage, saveImage } from "@/server/files";
import { isId, uploadRoute } from "@/server/http";
import { currentMember } from "@/server/session";

export const POST = uploadRoute(MAX_IMAGE_BYTES, async ({ file, member, id, query }) => {
  const name = await saveImage(file, 1600);
  try {
    const [row] = await asMember(member.id, (db) =>
      db<{ unused: string | null }>("select app.post_set_creative($1, $2, $3) as unused", [
        id,
        { preview_path: name },
        query.get("confirm") === "yes",
      ]),
    );
    if (row.unused) await removeImage(row.unused);
  } catch (error) {
    await removeImage(name);
    throw error;
  }
});

export async function GET(request: Request, { params }: RouteContext<"/api/posts/[id]/preview">) {
  const { id } = await params;
  const version = new URL(request.url).searchParams.get("version") ?? "";
  const member = await currentMember();
  const [found] =
    member && isId(id) && isId(version)
      ? await asMember(member.id, (db) =>
          db<{ preview_path: string | null }>("select preview_path from post_versions where id = $1 and post_id = $2", [version, id]),
        )
      : [];
  if (!found?.preview_path) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await readImage(found.preview_path)), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
