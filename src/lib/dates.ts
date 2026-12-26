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

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Thu 24 Dec */
export const dayName = (date: string) => `${DAYS[weekday(date)]} ${shortDay(date)}`;
export const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Thursday */
export const longDayName = (date: string) => LONG_DAYS[weekday(date)];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-12" to December 2026 */
export const monthName = (month: string) => `${LONG_MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export function addMonths(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

const moment = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
/** 24 Dec, 1:45 pm */
export const formatMoment = (value: string) => moment.format(new Date(value));

/** 5 minutes ago, 2 hours ago, 3 days ago */
export function ago(moment: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(moment)) / 60_000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "just now";
  if (minutes < 60) return say(minutes, "minute");
  return minutes < 24 * 60 ? say(Math.floor(minutes / 60), "hour") : say(Math.floor(minutes / (24 * 60)), "day");
}

/** "6 days (30 Dec)", counting from today. */
export function endsIn(end: string, now = today()): string {
  const days = daysBetween(now, end);
  const when = days > 1 ? `in ${days} days` : days === 1 ? "tomorrow" : days === 0 ? "today" : days === -1 ? "yesterday" : `${-days} days ago`;
  return `${when} (${shortDay(end)})`;
}
