import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food from any AI assistant.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="text-lg text-stone-900 antialiased">{children}</body>
    </html>
  );
}
