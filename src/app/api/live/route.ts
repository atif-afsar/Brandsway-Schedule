import { asMember } from "@/server/db";
import { changedSince, onChange } from "@/server/live";
import { currentMember } from "@/server/session";

const LIFETIME = 10 * 60 * 1000;

/** Stays open and says "changed" when anything in the agency changes. */
export async function GET(request: Request) {
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const [agency] = await asMember(member.id, (db) => db<{ id: string }>("select id from agencies"));

  const drawn = Number(new URL(request.url).searchParams.get("drawn")) || 0;

  let stop = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      const send = (message: string) => controller.enqueue(encoder.encode(message));
      const unsubscribe = onChange(agency.id, () => send("data: changed\n\n"));
      // Proxies close quiet connections, so send an empty comment now and then.
      const beat = setInterval(() => send(": still here\n\n"), 25_000);
      // The browser reconnects by itself, which checks again that this person may still sign in.
      const end = setTimeout(() => {
        stop();
        controller.close();
      }, LIFETIME);
      stop = () => {
        unsubscribe();
        clearInterval(beat);
        clearTimeout(end);
      };
      request.signal.addEventListener("abort", () => stop());
      send("retry: 3000\n\n");
      // Something may have changed between drawing the page and opening this connection.
      if (changedSince(agency.id, drawn)) send("data: changed\n\n");
    },
    cancel: () => stop(),
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
