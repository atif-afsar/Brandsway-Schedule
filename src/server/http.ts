import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import type { Member } from "@/lib/roles";
import { isErrorCode, text, type ErrorCode } from "@/lib/text";
import { currentMember } from "./session";

const STATUS: Partial<Record<ErrorCode, number>> = {
  SIGNED_OUT: 401,
  BAD_LOGIN: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  STALE: 409,
  NEEDS_RECHECK: 409,
  NEXT_MONTH_HAS_WORK: 409,
  LINK_EXPIRED: 410,
  APPROVAL_ENDED: 410,
  ALREADY_ANSWERED: 409,
  OUTDATED: 409,
  SLOW_DOWN: 429,
  TOO_MANY_ATTEMPTS: 429,
  UNKNOWN: 500,
};

export class Fail extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly fields?: Record<string, string>,
  ) {
    super(code);
  }
}

function reply(error: unknown) {
  let code: ErrorCode = "UNKNOWN";
  let fields: Record<string, string> | undefined;
  if (error instanceof Fail) ({ code, fields } = error);
  // Our database functions raise P0001 with one of our own codes as the message.
  else if (error instanceof Error && "code" in error && error.code === "P0001" && isErrorCode(error.message))
    code = error.message;
  if (code === "UNKNOWN") console.error(error);
  return NextResponse.json({ error: { code, message: text.errors[code], fields } }, { status: STATUS[code] ?? 400 });
}

// Next.js passes no params at all to addresses without a [part].
type Context = { params: Promise<Record<string, string> | undefined> };
/** Blocks other websites from sending requests with our member's cookie. */
function checkOrigin(request: Request) {
  if (request.headers.get("origin") !== new URL(process.env.APP_URL!).origin) throw new Fail("FORBIDDEN");
}

async function routeId(context: Context): Promise<string> {
  const id = (await context.params)?.id ?? "";
  if (id && !isId(id)) throw new Fail("NOT_FOUND");
  return id;
}
export const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

type Input<S> = S extends z.ZodType ? z.output<S> : undefined;

async function readBody<S extends z.ZodType | undefined>(request: Request, schema: S): Promise<Input<S>> {
  checkOrigin(request);
  if (!schema) return undefined as Input<S>;
  const result = schema.safeParse(await request.json().catch(() => null));
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    throw new Fail("CHECK_FIELDS", fields);
  }
  return result.data as Input<S>;
}

/** An endpoint anyone can call, such as sign-in. */
export function visitorRoute<S extends z.ZodType | undefined>(
  schema: S,
  work: (args: { input: Input<S>; ip: string }) => Promise<unknown>,
) {
  return async (request: Request) => {
    try {
      const input = await readBody(request, schema);
      // Nginx sets x-real-ip itself, so callers cannot fake it.
      return NextResponse.json((await work({ input, ip: request.headers.get("x-real-ip") ?? "local" })) ?? {});
    } catch (error) {
      return reply(error);
    }
  };
}

/** An endpoint for signed-in people. Role checks happen in the database. */
export function memberRoute<S extends z.ZodType | undefined>(
  schema: S,
  work: (args: { input: Input<S>; member: Member; id: string }) => Promise<unknown>,
) {
  return async (request: Request, context: Context) => {
    try {
      const member = await currentMember();
      if (!member) throw new Fail("SIGNED_OUT");
      const input = request.method === "GET" ? (undefined as Input<S>) : await readBody(request, schema);
      return NextResponse.json((await work({ input, member, id: await routeId(context) })) ?? {});
    } catch (error) {
      return reply(error);
    }
  };
}

/** An endpoint that receives one file as the raw request body. */
export function uploadRoute(maxBytes: number, work: (args: { file: Buffer; member: Member; id: string; query: URLSearchParams }) => Promise<unknown>) {
  return async (request: Request, context: Context) => {
    try {
      const member = await currentMember();
      if (!member) throw new Fail("SIGNED_OUT");
      checkOrigin(request);
      const id = await routeId(context);
      const chunks: Uint8Array[] = [];
      let size = 0;
      // Counted while reading, so an oversized file is dropped instead of filling memory.
      for await (const chunk of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > maxBytes) throw new Fail("BAD_IMAGE");
        chunks.push(chunk);
      }
      return NextResponse.json((await work({ file: Buffer.concat(chunks), member, id, query: new URL(request.url).searchParams })) ?? {});
    } catch (error) {
      return reply(error);
    }
  };
}
