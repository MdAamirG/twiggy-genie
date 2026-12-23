import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-6 py-[20vh]">
      <h1 className="text-4xl font-bold">Twiggy Genie</h1>
      <p>Order food by chatting with Genie, our own assistant, or from any other AI assistant.</p>
      <Link className={buttonVariants()} href="/chat">
        Chat with Genie
      </Link>
      <p className="text-sm text-muted-foreground">Log in, or try it with one click as a demo user.</p>
      <p>
        Developers can connect an MCP client to <code>/mcp</code> now. See the{" "}
        <a className="underline" href="https://github.com/MdAamirG/twiggy-genie#readme">
          README
        </a>{" "}
        for a test token, or the <a className="underline" href="/api/docs">API docs</a>.
      </p>
    </main>
  );
}
