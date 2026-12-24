import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { text } from "@/lib/text";
import { listCharges } from "@/server/payments";
import { requirePage } from "@/server/session";
import { PaymentList } from "./payment-list";

export const metadata: Metadata = { title: text.pages.payments };

export default async function PaymentsPage() {
  const member = await requirePage("payments");
  return <PaymentList charges={await listCharges(member)} now={today()} />;
}
