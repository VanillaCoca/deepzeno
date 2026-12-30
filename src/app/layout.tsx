import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getServerLang } from "@/lib/lang-server";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Zeno — The Live Decision Board for Teams & AI",
    template: "%s · Zeno",
  },
  description:
    "One calm decision board for Deciding, Decided, and Not Doing. Align teammates live with a link, and stream the exact same DECISIONS.md and MCP rules to Claude Code and Cursor.",
  applicationName: "Zeno",
};

export const viewport: Viewport = {
  themeColor: "#FAF9F5",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const lang = await getServerLang();

  return (
    <html lang={lang}>
      <body className="min-h-screen bg-paper text-ink font-sans antialiased selection:bg-open-tint selection:text-ink">
        {children}
      </body>
    </html>
  );
}
