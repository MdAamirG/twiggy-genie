import type { Metadata } from "next";
import { Chat } from "@/components/chat";

export const metadata: Metadata = { title: "Genie" };

export default function ChatPage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pt-6 sm:px-6 sm:pt-8">
      <Chat />
    </main>
  );
}
