import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zeno v2 — Decision Ledger for Founding Teams",
  description:
    "Headless decision truth layer for 2–5 person AI founding teams. MCP 2026-07-28 + IDE Hooks + 1-Page SuperMap Review Board.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
