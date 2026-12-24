import type { Metadata } from "next";
import { Upcoming } from "@/components/app/upcoming";
import { text } from "@/lib/text";

export const metadata: Metadata = { title: text.pages.clients };

export default function Page() {
  return <Upcoming page="clients" />;
}
