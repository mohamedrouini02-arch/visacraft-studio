import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VisaCraft — Payslips, Algérie Poste CCP & Certified Translations",
  description:
    "Precision consular document studio for Algerian travel agencies: synced monthly payslips, vector CCP statements with dynamic postal stamps, and certified translations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[#f5f5f4] text-zinc-900 antialiased min-h-screen selection:bg-zinc-900 selection:text-white">
        {children}
      </body>
    </html>
  );
}
