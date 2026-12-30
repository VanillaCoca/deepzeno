import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zeno — Quiet Decision Ledger for Teams & AI Agents",
  description:
    "Keep Open, Decided, and Not Doing on one calm page. Share an invite link to align with teammates and sync live rules to Claude Code and Cursor.",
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
