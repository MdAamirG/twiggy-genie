"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Fragment, type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import { AllergyCard } from "@/components/allergy-card";
import { useCart } from "@/components/cart";
import { CartPanel } from "@/components/cart-panel";
import { OrderStatus, useActiveOrders } from "@/components/order-status";
import { PreviewCard } from "@/components/preview-card";
import { useSession } from "@/components/session";
import { useSuggestion } from "@/components/suggestion";
import { useUsual } from "@/components/usual";
import { ToolCard } from "@/components/tool-card";
import { MicButton, useReadAloud, VoiceOptions } from "@/components/voice";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, callApi, CHAT_KEY, errorFrom, forgetChat, type Profile } from "@/lib/api";
import { countOf, type Preview, rupees } from "@/lib/cart";
import { STATUS_NAMES } from "@/lib/order";

/** What Genie asked, with a button for each answer. A tap sends the button's message, as if it had been typed. */
type Question = {
  /** Missing while an older API is still live, in the minute after a release. */
  options?: { label: string; detail?: string; message: string }[];
  /** Only for a question that places an order. */
  confirmation_id?: string;
  expires_at?: string;
};
type Message = UIMessage<{ chat_id: string }, { question: Question; allergies: { allergens: string[] }; retry: object; reset: object }>;

type Saved = { running: boolean; messages: Message[] };

/** Each finds something safe for all three demo users: Mumbai has no sweets and no dosa that a Jain user can eat. */
const EXAMPLES = ["Something spicy under ₹300", "Ek plate rice mangwa do", "Whatever delivers fastest"];

/** What Genie keeps to, from the profile. */
const DISHES: Record<string, string> = { veg: "Vegetarian dishes only", jain: "Jain dishes only", eggetarian: "Vegetarian dishes and eggs only", nonveg: "Any kind of dish" };
const rulesOf = ({ diet, allergens }: Profile) => `${DISHES[diet]}${allergens.length > 0 ? `, without ${allergens.join(" or ").replaceAll("_", " ")}` : ""}.`;

/** The server keeps the chat, so only its id and the new message are sent (D55). The id comes with the first reply. */
const transport = new DefaultChatTransport<Message>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages, body }) => ({
    body: {
      ...body,
      chat_id: chatIdOf(messages),
      message: textOf(messages.findLast(({ role }) => role === "user")!), // on a retry, the last one is Genie's
    },
  }),
  fetch: async (url, init) => {
    const res = await fetch(url, init).catch(() => undefined);
    if (!res?.ok) throw await errorFrom(res);
    return res;
  },
});

const textOf = (message: Message) => message.parts.filter(isTextUIPart).map((part) => part.text).join("");

/** Whether a model broke off while writing this. The next one's reply takes its place, and the server doesn't save it either. */
const brokeOff = (parts: Message["parts"], at: number) => parts.slice(at).find((part) => !isTextUIPart(part))?.type === "data-reset";

/** What Genie says in a message, one text after the other, without what a model took back. */
const spokenOf = ({ parts }: Message) => parts.flatMap((part, at) => (isTextUIPart(part) && !brokeOff(parts, at) ? [part.text] : [])).join(" ");

const chatIdOf = (messages: Message[]) => messages.findLast((message) => message.metadata)?.metadata?.chat_id;

/** How often Genie has touched the cart so far. */
const cartChanges = (messages: Message[]) =>
  messages.flatMap((message) => message.parts).filter((part) => isToolUIPart(part) && part.state === "output-available" && ["add_to_cart", "swap_dish", "place_order"].includes(getToolName(part))).length;

/** The preview a question is about, if Genie showed it in the same message. */
const previewOf = (message: Message, { confirmation_id }: Question) =>
  message.parts.flatMap((part) => (isToolUIPart(part) && getToolName(part) === "preview_order" && part.state === "output-available" ? [part.output as Preview] : []))
    .find((preview) => confirmation_id && preview.confirmation_id === confirmation_id);

/** The answers to a question as buttons. They switch off when the preview they would order has expired. */
function Answers({ question, disabled, onAnswer }: { question: Question; disabled: boolean; onAnswer: (message: string) => void }) {
  const { expires_at, options = [] } = question; // none: the answer is typed
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!expires_at) return;
    const timer = setTimeout(() => setExpired(true), new Date(expires_at).getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [expires_at]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={option.message}
            variant={expires_at ? "default" : "outline"}
            className="h-auto min-h-11 flex-col items-start py-2 text-left whitespace-normal"
            disabled={disabled || expired}
            onClick={() => onAnswer(option.message)}
          >
            <span>{option.label}</span>
            {option.detail && <span className="text-sm font-normal">{option.detail}</span>}
          </Button>
        ))}
      </div>
      {expired && <p className="text-sm text-muted-foreground">This preview has expired. Say yes to get a new one.</p>}
    </div>
  );
}

/** Something that phones show folded, above the message box. */
const Fold = ({ summary, children }: { summary: ReactNode; children: ReactNode }) => (
  <details className="group rounded-lg bg-secondary lg:hidden">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-90" />
      {summary}
    </summary>
    <div className="max-h-[40dvh] overflow-auto px-3 pb-3">{children}</div>
  </details>
);

export function Conversation({ profile }: { profile: Profile }) {
  const { setProfile } = useSession();
  const end = useRef<HTMLDivElement>(null);
  const endOfLog = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const sent = useRef("");
  /** Whether the chat is still to be fetched from the server, or Genie is finishing a reply there that this page can't stream. */
  const [fetching, setFetching] = useState(() => localStorage.getItem(CHAT_KEY) !== null);
  const { messages, setMessages, sendMessage, status, error, clearError } = useChat<Message>({
    transport,
    onError: (thrown) => {
      if (thrown instanceof ApiError && thrown.code === "UNAUTHORIZED") setProfile(null);
      const taken = thrown instanceof ApiError && thrown.code === "CHAT_BUSY"; // by a turn begun in another tab, say
      if (taken) setText(sent.current);
      // Or the connection dropped. The turn goes on without it (D55).
      if (taken || thrown instanceof TypeError) setFetching(true);
    },
  });
  const streaming = status === "submitted" || status === "streaming";
  const busy = fetching || streaming;
  const [voiceProblem, setVoiceProblem] = useState<string>();
  const latest = messages.at(-1);
  const [aloud, setAloud] = useReadAloud(streaming, latest?.role === "assistant" ? spokenOf(latest) : "");

  const chat_id = chatIdOf(messages);
  useEffect(() => {
    if (chat_id) localStorage.setItem(CHAT_KEY, chat_id);
  }, [chat_id]);

  useEffect(() => {
    if (!fetching) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const id = chatIdOf(messages) ?? localStorage.getItem(CHAT_KEY); // its own first: another tab may have begun a new one
    async function load() {
      if (!id) return setFetching(false);
      let running = true; // also while the server can't be reached
      try {
        const saved = await callApi<Saved>("GET", `/api/chat/${id}`);
        if (left) return;
        setMessages(saved.messages.map((message) => ({ ...message, metadata: { chat_id: id } })));
        running = saved.running;
      } catch (thrown) {
        if (left) return;
        const code = thrown instanceof ApiError && thrown.code;
        if (code === "UNAUTHORIZED") return setProfile(null);
        if (code === "CHAT_NOT_FOUND") {
          startAfresh(); // another account's, or deleted since
          running = false;
        }
      }
      if (running) timer = setTimeout(() => void load(), 2000);
      else {
        clearError();
        setFetching(false);
      }
    }
    void load();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [fetching]);

  /** The old chat stays on the server, but this browser forgets it. The cart is kept. */
  function startAfresh() {
    forgetChat();
    setMessages([]);
    setNews([]);
    clearError();
    setFetching(false);
  }

  const { cart, refresh } = useCart();
  const usual = useUsual(profile);
  const suggestion = useSuggestion(profile);
  const changes = cartChanges(messages);
  useEffect(() => void refresh(), [changes, refresh]);

  /** Lines about orders (D79). They live only on this page: the server never gets them, so they can't touch what a yes means. */
  const [news, setNews] = useState<{ after: number; text: string }[]>([]);
  const orders = useActiveOrders(changes, (text) => setNews((lines) => [...lines, { after: messages.length, text }]));
  useEffect(() => {
    // Only for a reader at the end of the chat. Anyone reading further up stays there.
    const { scrollHeight, scrollTop, clientHeight } = document.documentElement;
    if (news.length > 0 && scrollHeight - scrollTop - clientHeight < 200) end.current?.scrollIntoView({ block: "end" });
  }, [news]);
  const newsAfter = (count: number) =>
    news.map(
      ({ after, text }, index) =>
        after === count && (
          <p key={index} className="border-l-4 border-primary pl-3 font-semibold">
            {text}
          </p>
        ),
    );

  useEffect(() => {
    if (messages.length > 0) end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  function send(message: string, confirmation_id?: string) {
    if (busy || !message.trim()) return;
    setText("");
    setVoiceProblem(undefined);
    sent.current = message;
    void sendMessage({ text: message }, { body: { confirmation_id } });
  }

  /** Only if the server says that the turn stopped. After a lost connection it may still be going on. */
  const canRetry = !busy && messages.at(-1)?.parts.at(-1)?.type === "data-retry";
  const problem = busy
    ? undefined
    : ((error instanceof TypeError ? "The connection dropped. Please send that again." : error?.message) ??
      (canRetry
        ? "Genie was too busy to finish this. Your cart is safe."
        : messages.at(-1)?.role === "user" && "Genie's reply to this was lost. Check your cart, then send it again."));

  const summary = cart && (cart.lines.length > 0 ? `Cart: ${countOf(cart)}, ${rupees(cart.total)}` : "Cart: empty");
  return (
    <div className="grid flex-1 gap-x-14 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-4xl leading-none font-extrabold">Ask Genie</h1>
            <p className="mt-1 text-muted-foreground">{rulesOf(profile)}</p>
          </div>
          {(messages.length > 0 || fetching) && (
            // Works while the old chat can't be reached, too.
            <Button
              variant="outline"
              disabled={streaming}
              onClick={() => {
                startAfresh();
                endOfLog.current?.focus({ preventScroll: true }); // this button vanishes, too
              }}
            >
              New chat
            </Button>
          )}
        </div>
        <div
          role="log"
          aria-live="polite"
          aria-label="Chat with Genie"
          aria-busy={busy}
          className="flex flex-1 flex-col gap-6"
          onClick={({ target }) => {
            // The chat's buttons vanish once used, which would send a keyboard user back to the top of the page.
            if ((target as Element).closest("button")) endOfLog.current?.focus({ preventScroll: true });
          }}
        >
          {messages.length === 0 && !fetching && (
            <div>
              <p className="border-b-4 border-primary pb-2 text-lg">Say it in English or Hinglish. For example:</p>
              {[
                ...(usual ? [{ label: `Your usual from ${usual.restaurant.name}?`, message: `My usual from ${usual.restaurant.name}, please` }] : []),
                ...(suggestion ? [{ label: suggestion.title, message: suggestion.message }] : []),
                ...EXAMPLES.map((example) => ({ label: example, message: example })),
              ].map(({ label, message }) => (
                <Button
                  key={label}
                  variant="ghost"
                  className="h-auto w-full justify-between rounded-none border-b-border px-0 py-3 text-left font-display text-2xl leading-tight font-bold whitespace-normal text-primary sm:text-3xl"
                  onClick={() => send(message)}
                >
                  {label}
                  <ArrowRight aria-hidden="true" className="size-6" />
                </Button>
              ))}
            </div>
          )}
          {newsAfter(0)}
          {messages.map((message, at) => (
            <Fragment key={message.id}>
              <div className="space-y-3">
                <span className="sr-only">{message.role === "user" ? "You:" : "Genie:"}</span>
                {message.role === "user" ? (
                  <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-primary px-4 py-2 text-lg break-words whitespace-pre-wrap text-primary-foreground">
                    {textOf(message)}
                  </p>
                ) : (
                  message.parts.map((part, index) => {
                    if (part.type === "data-question") {
                      const question = part.data;
                      const preview = previewOf(message, question);
                      // Only the latest question can be answered.
                      const answers = message === messages.at(-1) && (
                        <Answers key={question.confirmation_id} question={question} disabled={busy} onAnswer={(answer) => send(answer, question.confirmation_id)} />
                      );
                      return preview ? (
                        <PreviewCard key={index} preview={preview}>
                          {answers}
                        </PreviewCard>
                      ) : (
                        <div key={index}>{answers}</div>
                      );
                    }
                    if (part.type === "data-allergies") return <AllergyCard key={index} allergens={part.data.allergens} profile={profile} onSaved={setProfile} />;
                    if (isToolUIPart(part)) return <ToolCard key={part.toolCallId} name={getToolName(part)} call={part} running={busy} />;
                    if (!isTextUIPart(part) || !part.text || brokeOff(message.parts, index)) return null;
                    return (
                      <p key={index} className="max-w-[60ch] text-lg break-words whitespace-pre-wrap">
                        {part.text}
                      </p>
                    );
                  })
                )}
              </div>
              {newsAfter(at + 1)}
            </Fragment>
          ))}
          {busy && (
            <p role="status" className="text-sm text-muted-foreground">
              {fetching && messages.length === 0 ? "Opening your chat…" : "Genie is working on it…"}
            </p>
          )}
          <FieldError>{problem}</FieldError>
          {canRetry && (
            // Without a message of its own, the reply goes on where it stopped.
            <Button variant="outline" className="h-11 self-start" onClick={() => void sendMessage(undefined, { body: { retry: true } })}>
              Retry
            </Button>
          )}
          <div ref={endOfLog} tabIndex={-1} className="outline-none" />
        </div>
        <div className="sticky bottom-0 space-y-2 bg-background py-4">
          {orders[0] && (
            <Fold summary={orders.length > 1 ? `Orders: ${orders.length}, latest: ${STATUS_NAMES[orders[0].status]}` : `Order: ${STATUS_NAMES[orders[0].status]}`}>
              <OrderStatus orders={orders} />
            </Fold>
          )}
          {cart && (
            <Fold summary={summary}>
              <CartPanel cart={cart} />
            </Fold>
          )}
          <FieldError>{voiceProblem}</FieldError>
          <form
            className="flex gap-2"
            onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
              event.preventDefault();
              send(text);
            }}
          >
            <MicButton disabled={busy} onWords={setText} onSay={send} onProblem={setVoiceProblem} />
            <Input
              aria-label="Message to Genie"
              placeholder="What would you like to eat?"
              autoComplete="off"
              maxLength={2000}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit" className="h-12 px-6" disabled={busy} focusableWhenDisabled>
              Send
            </Button>
          </form>
          <VoiceOptions aloud={aloud} onAloud={setAloud} />
        </div>
        <div ref={end} />
      </div>
      {(cart || orders.length > 0) && (
        <aside aria-label="Your orders and cart" className="sticky top-24 hidden h-fit max-h-[calc(100dvh-7rem)] space-y-8 overflow-y-auto lg:block">
          {orders.length > 0 && (
            <section>
              <h2 className="mb-3 border-b-4 border-primary pb-1 text-xl font-bold">{orders.length > 1 ? "Your orders" : "Your order"}</h2>
              <OrderStatus orders={orders} />
            </section>
          )}
          {cart && (
            <section>
              <h2 className="mb-3 border-b-4 border-primary pb-1 text-xl font-bold">Your cart</h2>
              <CartPanel cart={cart} />
            </section>
          )}
        </aside>
      )}
    </div>
  );
}
