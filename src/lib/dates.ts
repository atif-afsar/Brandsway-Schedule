/** Dates are plain "2026-12-24" text, so no time zone can shift them. */
const DAY = 86_400_000;
const toUtc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromUtc = (time: number) => new Date(time).toISOString().slice(0, 10);

export const addDays = (date: string, days: number) => fromUtc(toUtc(date) + days * DAY);
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY);
/** 0 is Sunday. */
export const weekday = (date: string) => new Date(toUtc(date)).getUTCDay();
export const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtc(value)) && fromUtc(toUtc(value)) === value;

/** Today in India, wherever the server or browser is. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 24 Dec */
export const shortDay = (date: string) => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
/** 24 Dec 2026 */
export const longDay = (date: string) => `${shortDay(date)} ${date.slice(0, 4)}`;

/** "6 days (30 Dec)", counting from today. */
export function endsIn(end: string, now = today()): string {
  const days = daysBetween(now, end);
  const when = days > 1 ? `in ${days} days` : days === 1 ? "tomorrow" : days === 0 ? "today" : `${-days} days ago`;
  return `${when} (${shortDay(end)})`;
}
