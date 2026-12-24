import type { Metadata, Viewport } from "next";
import { Anek_Latin } from "next/font/google";
import { Toaster } from "sonner";
import { text } from "@/lib/text";
import "./globals.css";

const anek = Anek_Latin({ variable: "--font-anek", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: { default: `BrandsWay ${text.product}`, template: `%s · BrandsWay ${text.product}` },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#f3f4f7", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anek.variable} antialiased`}>
      <body className="font-sans">
        {children}
        <Toaster position="bottom-center" mobileOffset={{ bottom: 80 }} toastOptions={{ className: "!font-sans !text-[15px] !text-ink !rounded-xl !border-line" }} />
      </body>
    </html>
  );
}
