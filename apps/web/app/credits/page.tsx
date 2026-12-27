import type { Metadata } from "next";
import { DishPhoto } from "@/components/dish-photo";
import { Page } from "@/components/ui/surface";
import { PHOTOS } from "@/lib/dishes";

export const metadata: Metadata = { title: "Photo credits" };

const LINK = "rounded-sm underline underline-offset-4 hover:text-link";

export default function CreditsPage() {
  return (
    <Page>
      <h1 className="type-h1">Photo credits</h1>
      <p className="mt-4 max-w-[60ch] text-muted-foreground">
        The dish photos come from Wikimedia Commons. We cut each to a square and made it smaller, and our versions stay under the same licences. They show the kind of
        dish, not one restaurant’s own.
      </p>
      <ul className="mt-8 grid gap-x-12 border-t md:grid-cols-2">
        {Object.entries(PHOTOS).map(([name, { title, author, page, license, licenseUrl }]) => (
          <li key={name} className="flex items-center gap-4 border-b py-4">
            <DishPhoto name={name} sizes="64px" className="size-16" />
            <div className="min-w-0">
              <h2 className="type-h4">{name}</h2>
              <p className="type-small wrap-anywhere text-muted-foreground">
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
    </Page>
  );
}
