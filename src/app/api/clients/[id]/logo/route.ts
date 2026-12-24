import { MAX_IMAGE_BYTES } from "@/lib/clients";
import { asMember } from "@/server/db";
import { readImage, removeImage, saveImage } from "@/server/files";
import { isId, uploadRoute } from "@/server/http";
import { currentMember } from "@/server/session";

export const POST = uploadRoute(MAX_IMAGE_BYTES, async ({ file, member, id }) => {
  const name = await saveImage(file, 320);
  try {
    const [row] = await asMember(member.id, (db) =>
      db<{ previous: string | null }>("select app.client_set_logo($1, $2) as previous", [id, name]),
    );
    if (row.previous) await removeImage(row.previous);
  } catch (error) {
    await removeImage(name);
    throw error;
  }
});

export async function GET(_request: Request, { params }: RouteContext<"/api/clients/[id]/logo">) {
  const { id } = await params;
  const member = await currentMember();
  const [client] =
    member && isId(id)
      ? await asMember(member.id, (db) =>
          db<{ logo_url: string | null }>("select logo_url from app.client_basics() where id = $1", [id]),
        )
      : [];
  if (!client?.logo_url) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await readImage(client.logo_url)), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
