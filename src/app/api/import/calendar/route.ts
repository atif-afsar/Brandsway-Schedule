import { calendarArgs, calendarImportSchema, type CalendarResult } from "@/lib/calendar";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

/** Every client in the file is saved together, or none is. */
export const POST = memberRoute(calendarImportSchema, ({ input, member }) =>
  asMember(member.id, async (db) => {
    const total: CalendarResult = { added: 0, updated: 0, skipped: 0, removed: 0 };
    for (const client of input.clients) {
      const [row] = await db<CalendarResult>("select added, updated, skipped, removed from app.import_calendar($1, $2, $3, $4, $5, $6, $7, $8, $9)", calendarArgs(client));
      total.added += row.added;
      total.updated += row.updated;
      total.skipped += row.skipped;
      total.removed += row.removed;
    }
    return total;
  }),
);
