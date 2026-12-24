import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import { NAME, PROMO } from "@/lib/catalog";
import { day } from "@/lib/format";
import { SITE } from "@/lib/snippets";
import "./globals.css";

const sans = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-sans" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: `${NAME}: open models over one API`, template: `%s · ${NAME}` },
  description: `Call open-source models over one OpenAI-compatible API or an MCP server. They run on our machine, so yours doesn't have to. Free until ${day(PROMO.until)}.`,
};
export const viewport: Viewport = { themeColor: "#eef0f3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
