import type { Metadata } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AddressProvider } from "@/components/address";
import { CartProvider } from "@/components/cart";
import { Header } from "@/components/header";
import { SessionProvider } from "@/components/session";
import "./globals.css";

// Both are by Ek Type in Mumbai, and have the ₹ sign. Next.js serves them from our own address.
const baloo = Baloo_2({ subsets: ["latin"], variable: "--font-baloo" });
const mukta = Mukta({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-mukta" });

export const metadata: Metadata = {
  title: { default: "Twiggy Genie", template: "%s · Twiggy Genie" },
  description: "Order food by browsing, by chatting with Genie, or from any AI assistant.",
};

/** The API's session cookie. Scripts can't read it, but the server sees whether there is one. */
const SESSION_COOKIE = "twiggy_session";

export default async function Layout({ children }: { children: ReactNode }) {
  const hasCookie = (await cookies()).has(SESSION_COOKIE);
  return (
    <html lang="en" className={`${baloo.variable} ${mukta.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#content" className="sr-only z-50 rounded-lg bg-primary text-primary-foreground focus:not-sr-only focus:fixed focus:px-4 focus:py-3 focus:top-2 focus:left-2">
          Skip to content
        </a>
        <SessionProvider hasCookie={hasCookie}>
          <AddressProvider>
            <CartProvider>
              <Header />
              <div id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
                {children}
              </div>
            </CartProvider>
          </AddressProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
