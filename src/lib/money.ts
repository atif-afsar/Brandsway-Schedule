const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** Paise to "₹1,25,000". */
export const formatMoney = (paise: number) => rupees.format(paise / 100);

/** "20,000" or "₹20000.50" to paise. Returns null when it is not an amount. */
export function parseMoney(value: string): number | null {
  const clean = value.replace(/[₹,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, part = ""] = clean.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
