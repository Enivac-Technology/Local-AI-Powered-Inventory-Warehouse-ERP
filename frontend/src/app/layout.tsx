import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Enivac ERP — Local AI Inventory & Warehouse Intelligence",
  description: "100% offline local ML-powered ERP by Enivac Technology. Zero external APIs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>{children}</body>
    </html>
  );
}
