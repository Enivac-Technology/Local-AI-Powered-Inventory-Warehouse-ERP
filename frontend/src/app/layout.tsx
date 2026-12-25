import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NexusERP Local AI — Inventory & Warehouse Intelligence",
  description: "100% offline local ML-powered ERP for small & medium businesses. Zero external APIs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
