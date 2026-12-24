import type { Metadata } from "next";
import { DishPhoto } from "@/components/dish-photo";
import { PHOTOS } from "@/lib/dishes";

export const metadata: Metadata = { title: "Photo credits" };

const LINK = "underline underline-offset-4 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring";

export default function CreditsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
      <h1 className="text-5xl leading-[0.95] font-extrabold sm:text-7xl">Photo credits</h1>
      <p className="mt-4 max-w-[60ch] text-lg">
        The dish photos come from Wikimedia Commons. We cut each to a square and made it smaller, and our versions stay under the same licences. They show the kind of
        dish, not one restaurant’s own.
      </p>
      <ul className="mt-8 grid gap-x-12 border-t-4 border-primary md:grid-cols-2">
        {Object.entries(PHOTOS).map(([name, { title, author, page, license, licenseUrl }]) => (
          <li key={name} className="flex items-center gap-4 border-b py-4">
            <DishPhoto name={name} className="size-16" />
            <div className="min-w-0">
              <h2 className="text-xl leading-tight font-bold">{name}</h2>
              <p className="wrap-anywhere">
                <a className={LINK} href={page}>
                  {title}
                </a>{" "}
                by {author},{" "}
                <a className={LINK} href={licenseUrl}>
                  {license}
                </a>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
