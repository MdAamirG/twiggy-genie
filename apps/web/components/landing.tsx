import Link from "next/link";
import { DemoUsers } from "@/components/log-in";

const LINK = "font-medium underline underline-offset-4";

export function Landing() {
  return (
    <main>
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-8 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr] lg:py-20">
          <div className="space-y-6">
            <h1 className="max-w-[15ch] text-5xl leading-[1.02] font-bold sm:text-6xl">Say what you feel like. Dinner follows.</h1>
            <p className="max-w-[46ch] text-lg text-primary-foreground/85">
              Twiggy delivers from 120 restaurants in six Indian cities. Browse the menus, or ask Genie in English or Hinglish. Your diet and allergies count
              on every dish, and nothing is ordered until you say yes.
            </p>
          </div>
          <section aria-labelledby="demo" className="h-fit space-y-4 rounded-2xl lg:col-start-2 lg:row-span-2 lg:row-start-1 bg-background p-5 text-foreground sm:p-6">
            <div>
              <h2 id="demo" className="text-2xl font-bold">
                Try it now
              </h2>
              <p className="text-muted-foreground">Pick a demo user. One click, no account.</p>
            </div>
            <DemoUsers />
            <p className="text-sm text-muted-foreground">Everyone who picks the same one shares its cart and orders, so don&apos;t enter real details.</p>
            <p>
              <Link className={LINK} href="/signup">
                Sign up
              </Link>{" "}
              for an account of your own, or{" "}
              <Link className={LINK} href="/login">
                log in
              </Link>
              .
            </p>
          </section>
          <Example />
        </div>
      </section>
      <section aria-labelledby="assistants" className="mx-auto max-w-6xl space-y-3 px-4 py-12 sm:px-6">
        <h2 id="assistants" className="text-2xl font-bold">
          Already have an assistant?
        </h2>
        <p className="max-w-[62ch]">
          Claude, Cursor and other MCP clients can order from Twiggy too, under the same rules. Connect one to <code>/mcp</code>: the{" "}
          <a className={LINK} href="https://github.com/MdAamirG/twiggy-genie#readme">
            README
          </a>{" "}
          shows how to get a test token, and the{" "}
          <a className={LINK} href="/api/docs">
            API docs
          </a>{" "}
          list every route. Orders are simulated, and no payment is taken.
        </p>
      </section>
    </main>
  );
}

/** A real request from the dataset, with a dish that answers it. */
const Example = () => (
  <figure className="max-w-md space-y-2">
    <figcaption className="text-sm text-primary-foreground/75">For example</figcaption>
    <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-marigold px-4 py-2 font-medium text-marigold-foreground">
      Something spicy under ₹300, no peanuts
    </p>
    <div className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-primary-foreground px-4 py-3 text-foreground">
      Mysore Masala Dosa from Sweet Corner 85, ₹272. It has no peanuts. Shall I order it?
    </div>
  </figure>
);
