"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { ArrowDown, ArrowUp, Bike, CloudSun, Flame, History, type LucideIcon, RotateCcw, ShieldX, SquarePen, Timer, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { Fragment, type KeyboardEvent, type SubmitEvent, useEffect, useRef, useState } from "react";
import { AllergyCard } from "@/components/allergy-card";
import { useCart } from "@/components/cart";
import { DishRow, type FoundDish } from "@/components/dish-row";
import { GenieAvatar, Lamp } from "@/components/logo";
import { useActiveOrders } from "@/components/order-status";
import { type Placed, PlacedCard } from "@/components/placed-card";
import { PreviewCard, SecondYes, SIMULATED } from "@/components/preview-card";
import { useSession } from "@/components/session";
import { type Memory, PanelDrawer, SidePanel } from "@/components/side-panel";
import { doing, Steps } from "@/components/steps";
import { useSuggestion } from "@/components/suggestion";
import { Trace, type Turn } from "@/components/trace";
import { useUsual } from "@/components/usual";
import { MicButton, useReadAloud, VoiceOptions } from "@/components/voice";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Ambient } from "@/components/ui/surface";
import { WhyChips } from "@/components/why-chips";
import { ApiError, callApi, CHAT_KEY, errorFrom, forgetChat, type Profile } from "@/lib/api";
import { takeAsk } from "@/lib/ask";
import { type Preview, rupees } from "@/lib/cart";
import { baseOf } from "@/lib/dishes";
import { temptingFor } from "@/lib/forbidden";
import { type News, withNews } from "@/lib/news";
import { whyFits } from "@/lib/why";

/** What Genie asked, with a button for each answer. A tap sends the button's message, as if it had been typed. */
type Question = {
  kind: string;
  /** Missing while an older API is still live, in the minute after a release. */
  options?: { label: string; detail?: string; message: string }[];
  /** Only for a question that places an order. */
  confirmation_id?: string;
  expires_at?: string;
  total?: number;
  /** The user's limit for this order. */
  budget?: number;
  /** This is the second question about a high total. */
  acknowledged?: boolean;
};
type Message = UIMessage<{ chat_id: string; turn?: Turn }, { question: Question; allergies: { allergens: string[] }; retry: object; reset: object }>;

type Saved = { running: boolean; messages: Message[] };

/** Each finds something safe for all three demo users: Mumbai has no sweets and no dosa that a Jain user can eat. */
const EXAMPLES: [LucideIcon, string][] = [
  [Flame, "Something spicy under ₹300"],
  [UtensilsCrossed, "Ek plate rice mangwa do"],
  [Timer, "Whatever delivers fastest"],
];

/** What Genie keeps to, from the profile. */
const DISHES: Record<string, string> = { veg: "Vegetarian dishes only", jain: "Jain dishes only", eggetarian: "Vegetarian dishes and eggs only", nonveg: "Any kind of dish" };
const rulesOf = ({ diet, allergens }: Profile) => `${DISHES[diet]}${allergens.length > 0 ? `, without ${allergens.join(" or ").replaceAll("_", " ")}` : ""}.`;

/** A dish in the middle of a sentence, as one would type it. */
const nameIn = (dish: string) => baseOf(dish).replace("Hyderabadi ", "").replace(/ \(.*/, "").toLowerCase();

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

/** The results of a tool in some messages, without those it refused. */
const resultsOf = <Output extends object>(messages: Message[], tool: string) =>
  messages.flatMap(({ parts }) =>
    parts.flatMap((part) => (isToolUIPart(part) && getToolName(part) === tool && part.state === "output-available" && !("error" in (part.output as object)) ? [part.output as Output] : [])),
  );

/** Every dish that Genie's searches in these messages found, by its id. */
const foundIn = (messages: Message[]) =>
  new Map(
    resultsOf<{ restaurants: { name: string; dishes: Omit<FoundDish, "restaurant">[] }[] }>(messages, "search_restaurants").flatMap(({ restaurants }) =>
      restaurants.flatMap(({ name, dishes }) => dishes.map((dish) => [dish.id, { ...dish, restaurant: name }] as const)),
    ),
  );

/** The most that one dish may cost, if the latest search was told. */
const priceLimitIn = ({ parts }: Message) =>
  parts.flatMap((part) => (isToolUIPart(part) && getToolName(part) === "search_restaurants" ? [(part.input as { max_price?: number } | undefined)?.max_price] : [])).at(-1);

/** Allergies said in this chat. The server sends them once, when it first hears of them. */
const avoidingIn = (messages: Message[]) => messages.flatMap(({ parts }) => parts.flatMap((part) => (part.type === "data-allergies" ? part.data.allergens : [])));

/** Enough to choose from without a long scroll. */
const MOST_CARDS = 8;
const TOUCHES_CART = ["add_to_cart", "swap_dish", "preview_order", "place_order"];

/** What to show as photo cards for a message: the dishes Genie offered, or else what its search found, if nothing came of that yet. */
function cardsOf(message: Message, messages: Message[]) {
  const offered = resultsOf<{ offered: FoundDish[] }>([message], "offer_dishes").at(-1)?.offered;
  if (offered) {
    const found = foundIn(messages);
    return offered.map((dish) => ({ ...found.get(dish.id), ...dish }));
  }
  const settled = message.parts.some((part) => (part.type === "data-question" && part.data.kind !== "open") || (isToolUIPart(part) && TOUCHES_CART.includes(getToolName(part))));
  return settled ? [] : [...foundIn([message]).values()].slice(0, MOST_CARDS);
}

/** Turns true when a preview runs out. */
function useExpired(expires_at: string | undefined) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!expires_at) return;
    const timer = setTimeout(() => setExpired(true), new Date(expires_at).getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [expires_at]);
  return expired;
}

/** What Genie is doing right now, and which step that belongs to. A tool takes a moment; the long waits are for the model, before its first step and between two (D136). */
function stageOf(message: Message | undefined): { step: string; doing?: string; then: string } {
  const last = message?.role === "assistant" ? message.parts.findLast((part) => isToolUIPart(part) || (isTextUIPart(part) && part.text !== "")) : undefined;
  if (!last) return { step: "start", then: "Reading your message…" };
  if (!isToolUIPart(last)) return { step: "reply", then: "Writing the reply…" };
  const label = doing(getToolName(last));
  return { step: last.toolCallId, doing: label, then: last.state.startsWith("output") ? "Choosing the next step…" : label };
}

/** Long enough to read what a tool does, which is often done in a tenth of a second. */
const READ_MS = 700;
/** Longer than a step usually takes, so say why. */
const SLOW_MS = 7000;
/** Give it the step as its key, so that the clock starts again. */
function Waiting({ stage }: { stage: ReturnType<typeof stageOf> }) {
  const [label, setLabel] = useState(stage.doing ?? stage.then);
  useEffect(() => {
    const timers = [setTimeout(() => setLabel(stage.then), READ_MS), setTimeout(() => setLabel("The AI model is slow right now. Still working…"), SLOW_MS)];
    return () => timers.forEach(clearTimeout);
  }, [stage.then]);
  return <span className="shimmer-text">{label}</span>;
}

type AnswersProps = { question: Question; disabled: boolean; onAnswer: (message: string) => void };

/** The answers to a question as buttons. Without any, the answer is typed. */
const Answers = ({ question: { options = [] }, disabled, onAnswer }: AnswersProps) => (
  <div className="flex flex-wrap gap-2">
    {options.map((option) => (
      <Button key={option.message} variant="outline" className="h-auto min-h-11 flex-col items-start gap-0 py-2 text-left whitespace-normal" disabled={disabled} onClick={() => onAnswer(option.message)}>
        <span>{option.label}</span>
        {option.detail && <span className="type-small font-normal text-muted-foreground">{option.detail}</span>}
      </Button>
    ))}
  </div>
);

/** The one button that orders. It switches off when its preview has expired. */
function Consent({ question, disabled, onAnswer }: AnswersProps) {
  const { expires_at, options: [option] = [], total, acknowledged } = question;
  const expired = useExpired(expires_at);
  if (!option) return null;
  const amount = total === undefined ? "" : rupees(total);
  const label = option.label === "Yes, place it" ? "Place order" : option.label;
  return (
    <div className="w-full space-y-3">
      <Button size={acknowledged ? "lg" : "xl"} variant={acknowledged ? "warn" : "default"} className={acknowledged ? undefined : "w-full"} disabled={disabled || expired} onClick={() => onAnswer(option.message)}>
        {label.includes(amount) ? label : `${label} · ${amount}`}
      </Button>
      <p className="type-small text-muted-foreground">{expired ? "This preview has expired. Say yes to get a new one." : SIMULATED}</p>
    </div>
  );
}

/** Room for all three rows from the start, since some ideas come a moment later. */
export const IDEAS = "row-scroll -mx-4 grid grid-flow-col grid-rows-2 auto-cols-[15rem] gap-3 px-4 py-1 sm:mx-0 sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2 sm:grid-rows-3 sm:px-0";

export const Welcome = () => (
  <div className="space-y-2 sm:space-y-3">
    <Lamp className="h-16 text-link max-sm:hidden [@media(max-height:50rem)]:hidden" />
    <h2 className="type-h1">What shall we eat?</h2>
    <p className="max-w-[44ch] text-muted-foreground sm:text-xl sm:leading-8">Say it in English or Hinglish. You always see the exact order before it is placed.</p>
  </div>
);

export function Conversation({ profile }: { profile: Profile }) {
  const { setProfile } = useSession();
  const end = useRef<HTMLDivElement>(null);
  const endOfLog = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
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

  const { cart, refresh, openCart } = useCart();
  const usual = useUsual(profile);
  const suggestion = useSuggestion(profile);
  const changes = cartChanges(messages);
  useEffect(() => void refresh(), [changes, refresh]);

  /** An old chat opens at its top. Once something is said, the page follows the chat. */
  const [following, setFollowing] = useState(false);
  /** A line about each order (D79, D132). They live only on this page: the server never gets them, so they can't touch what a yes means. */
  const [news, setNews] = useState<News[]>([]);
  const orders = useActiveOrders(changes, (text, order_id) => setNews((lines) => withNews(lines, { order_id, after: messages.length, text })));
  useEffect(() => {
    // Only for a reader at the end of a chat they are in. Anyone who has just opened it, or reads further up, stays there.
    const { scrollHeight, scrollTop, clientHeight } = document.documentElement;
    if (following && news.length > 0 && scrollHeight - scrollTop - clientHeight < 200) end.current?.scrollIntoView({ block: "end" });
  }, [news.length, following]);
  const newsAfter = (count: number) =>
    news.map(
      ({ after, text, order_id }) =>
        after === count && (
          <Link key={order_id} href={`/orders/${order_id}`} className="mx-auto flex min-h-11 w-fit animate-rise items-center gap-2 rounded-full bg-info-soft px-4 py-2 font-semibold text-info underline-offset-4 hover:underline">
            <Bike aria-hidden="true" className="size-5 shrink-0" />
            <span key={text} className="animate-rise">
              {text}
            </span>
          </Link>
        ),
    );

  useEffect(() => void window.scrollTo(0, 0), []);
  useEffect(() => {
    if (following && messages.length > 0) end.current?.scrollIntoView({ block: "end" });
  }, [messages, status, following]);

  function send(message: string, confirmation_id?: string) {
    if (busy || !message.trim()) return;
    setFollowing(true);
    setText("");
    setVoiceProblem(undefined);
    sent.current = message;
    void sendMessage({ text: message }, { body: { confirmation_id } });
  }

  // What the welcome card asks for the user, once an earlier chat is back.
  useEffect(() => {
    if (busy) return;
    // Only once the page stays: useChat drops what is sent from a page that is mounted twice, as React does in development.
    const timer = setTimeout(() => {
      const message = takeAsk();
      if (message) send(message);
    });
    return () => clearTimeout(timer);
  }, [busy]);

  /** Only if the server says that the turn stopped. After a lost connection it may still be going on. */
  const canRetry = !busy && messages.at(-1)?.parts.at(-1)?.type === "data-retry";
  const problem = busy
    ? undefined
    : ((error instanceof TypeError ? "The connection dropped. Please send that again." : error?.message) ??
      (canRetry
        ? "Genie was too busy to finish this. Your cart is safe."
        : messages.at(-1)?.role === "user" && "Genie's reply to this was lost. Check your cart, then send it again."));

  /** Only the limit for a day takes more than a minute. */
  const isDone = !busy && error instanceof ApiError && error.code === "RATE_LIMITED" && (error.details.retry_after_s ?? 0) > 60;
  const isLost = !busy && !error && !canRetry && messages.at(-1)?.role === "user";

  const avoiding = [...new Set([...avoidingIn(messages), ...(cart?.exclusions ?? [])])].filter((key) => !profile.allergens.includes(key));
  const budgetOf = ({ budget }: Question) => budget ?? profile.budget;
  /** A limit that was said in this chat, which core names once a total is above it. */
  const overBudget = Number(/budget of ₹([\d,]+)/.exec(resultsOf<Preview>(messages, "preview_order").at(-1)?.acknowledgement_reasons?.join() ?? "")?.[1]?.replaceAll(",", "")) || undefined;
  const memory: Memory = {
    avoiding,
    limit: overBudget ?? messages.flatMap(({ parts }) => parts.flatMap((part) => (part.type === "data-question" && part.data.budget ? [part.data.budget] : []))).at(-1) ?? profile.budget,
    dish: [...resultsOf<Preview>(messages, "add_to_cart"), ...resultsOf<Preview>(messages, "swap_dish")].at(-1)?.lines.at(-1)?.name ?? [...foundIn(messages).values()][0]?.name,
    usual: usual ? `${usual.lines.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")} from ${usual.restaurant.name}` : undefined,
  };
  const panel = { cart, orders, memory, profile };

  const forbidden = temptingFor(profile);
  const ideas: { icon: LucideIcon; label: string; message: string }[] = [
    ...(usual ? [{ icon: History, label: `Your usual from ${usual.restaurant.name}?`, message: `My usual from ${usual.restaurant.name}, please` }] : []),
    ...(suggestion ? [{ icon: CloudSun, label: suggestion.title, message: suggestion.message }] : []),
    ...(forbidden ? [{ icon: ShieldX, label: `Order me ${nameIn(forbidden.dish)}`, message: `Order me ${nameIn(forbidden.dish)}` }] : []),
    ...EXAMPLES.map(([icon, example]) => ({ icon, label: example, message: example })),
  ];

  /** Everything Genie said, did and asked in one message. */
  function replyOf(message: Message) {
    const isLatest = message === latest;
    const calls = message.parts.flatMap((part) => (isToolUIPart(part) ? [{ name: getToolName(part), call: part }] : []));
    const asked = message.parts.find((part) => part.type === "data-question")?.data;
    const cards = isLatest && streaming ? [] : cardsOf(message, messages);
    const choosing = asked?.kind === "choice" && isLatest;
    const row = cards.length > 0 && (
      <div className="space-y-3">
        <WhyChips why={whyFits({ profile, avoiding, under: priceLimitIn(message) })} label="Why these fit you" />
        <DishRow
          dishes={cards}
          label={choosing ? "Dishes to choose from" : "Dishes Genie found"}
          avoiding={avoiding}
          disabled={busy}
          onChoose={choosing ? (index) => send(asked.options![index]!.message) : undefined}
        />
      </div>
    );
    function ask(question: Question) {
      if (question.kind === "choice" && row) return row;
      const answers = { question, disabled: busy, onAnswer: (answer: string) => send(answer, question.confirmation_id) };
      const isAsked = ({ confirmation_id }: Preview) => confirmation_id === question.confirmation_id;
      const preview = resultsOf<Preview>([message], "preview_order").find(isAsked);
      // Only the latest question can be answered.
      const consent = isLatest && question.confirmation_id && <Consent key={question.confirmation_id} {...answers} />;
      if (question.acknowledged && question.total !== undefined && consent) {
        return (
          <SecondYes total={question.total} reasons={resultsOf<Preview>(messages, "preview_order").find(isAsked)?.acknowledgement_reasons}>
            {consent}
          </SecondYes>
        );
      }
      if (preview) {
        return (
          <PreviewCard preview={preview} budget={budgetOf(question)}>
            {consent}
          </PreviewCard>
        );
      }
      return consent || (isLatest && <Answers {...answers} />);
    }
    return (
      <>
        {message.parts.map((part, index) => {
          if (part.type === "data-question") return <Fragment key={index}>{ask(part.data)}</Fragment>;
          if (part.type === "data-allergies") return <AllergyCard key={index} allergens={part.data.allergens} profile={profile} onSaved={setProfile} />;
          // One timeline for all steps, where the first of them was.
          if (isToolUIPart(part)) return part.toolCallId === calls[0]!.call.toolCallId && <Steps key="steps" calls={calls} running={busy && isLatest} />;
          if (!isTextUIPart(part) || !part.text || brokeOff(message.parts, index)) return null;
          return (
            <p key={index} className="max-w-[60ch] leading-7 break-words whitespace-pre-wrap">
              {part.text}
            </p>
          );
        })}
        {asked?.kind !== "choice" && row}
        {resultsOf<Placed>([message], "place_order").map((order) => (
          <PlacedCard key={order.order_id} order={order} />
        ))}
        {message.metadata?.turn && <Trace turn={message.metadata.turn} calls={calls.length} />}
      </>
    );
  }

  return (
    <div className="grid flex-1 gap-x-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Ambient />
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <GenieAvatar />
            <div>
              <h1 className="type-h3">Genie</h1>
              <p className="type-small text-muted-foreground">{rulesOf(profile)}</p>
            </div>
          </div>
          <div className="flex shrink-0">
          {messages.length > 0 && !following && !fetching && (
            <Button variant="ghost" className="max-sm:px-3" onClick={() => setFollowing(true)}>
              <ArrowDown aria-hidden="true" /> <span className="max-sm:sr-only">Go to the latest</span>
            </Button>
          )}
          {(messages.length > 0 || fetching) && (
            // Works while the old chat can't be reached, too.
            <Button
              variant="ghost"
              className="max-sm:px-3"
              disabled={streaming}
              onClick={() => {
                startAfresh();
                endOfLog.current?.focus({ preventScroll: true }); // this button vanishes, too
              }}
            >
              <SquarePen aria-hidden="true" /> <span className="max-sm:sr-only">New chat</span>
            </Button>
          )}
          </div>
        </div>
        <div
          role="log"
          aria-live="polite"
          aria-label="Chat with Genie"
          aria-busy={busy}
          className="flex flex-1 flex-col gap-6"
          onClick={({ target }) => {
            // The chat's buttons vanish once used, which would send a keyboard user back to the top of the page. "Add" on a dish stays.
            const button = (target as Element).closest("button");
            if (button && !button.closest("[data-stays]")) endOfLog.current?.focus({ preventScroll: true });
          }}
        >
          {messages.length === 0 && !fetching && (
            <div className="my-auto space-y-6 sm:space-y-8 sm:py-4">
              <Welcome />
              {/* On a phone they lie side by side in two rows, so that the message box never covers one. */}
              <ul className={IDEAS}>
                {ideas.map(({ icon: Icon, label, message }, index) => (
                  <li key={label} style={{ "--i": index }} className="stagger">
                    <button
                      type="button"
                      className="flex h-full min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg border bg-card/80 p-3 text-left leading-5 sm:min-h-16 sm:gap-4 sm:p-4 font-semibold shadow-1 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-input hover:shadow-2 active:translate-y-0"
                      onClick={() => send(message)}
                    >
                      <Icon aria-hidden="true" className="size-5 shrink-0 text-(--twig)" />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {newsAfter(0)}
          {messages.map((message, at) => (
            <Fragment key={message.id}>
              {message.role === "user" ? (
                <p className="ml-auto w-fit max-w-[85%] animate-rise rounded-lg rounded-br-sm bg-primary px-4 py-3 break-words whitespace-pre-wrap text-primary-foreground shadow-1">
                  <span className="sr-only">You: </span>
                  {textOf(message)}
                </p>
              ) : (
                <div className="min-w-0 space-y-4">
                  {/* After a retry, the reply goes on in a message of its own. */}
                  {messages[at - 1]?.role !== "assistant" && <span className="sr-only">Genie: </span>}
                  {replyOf(message)}
                </div>
              )}
              {newsAfter(at + 1)}
            </Fragment>
          ))}
          {busy && (
            <p role="status" className="flex animate-rise items-center gap-3 font-medium">
              <Lamp className="h-5 animate-pulse text-link" />
              {fetching && messages.length === 0 ? <span className="shimmer-text">Opening your chat…</span> : <Waiting key={stageOf(latest).step} stage={stageOf(latest)} />}
            </p>
          )}
          {problem && (
            <div className="max-w-xl animate-rise space-y-3 rounded-lg border border-danger/40 bg-danger-soft p-4">
              <FieldError>{problem}</FieldError>
              <div className="flex flex-wrap gap-2">
                {canRetry && (
                  // Without a message of its own, the reply goes on where it stopped.
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFollowing(true);
                      void sendMessage(undefined, { body: { retry: true } });
                    }}
                  >
                    <RotateCcw aria-hidden="true" /> Retry
                  </Button>
                )}
                {isLost && (
                  <Button variant="outline" onClick={openCart}>
                    See your cart
                  </Button>
                )}
                <Link href="/" className={buttonVariants({ variant: isDone ? "default" : "outline" })}>
                  Order from the shop
                </Link>
                {isDone && (
                  <Link href="/profile#assistants" className={buttonVariants({ variant: "outline" })}>
                    Connect your own assistant
                  </Link>
                )}
              </div>
            </div>
          )}
          <div ref={endOfLog} tabIndex={-1} />
        </div>
        {/* On a phone the page fades out behind it, so that the pills don't sit on top of a card. */}
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 space-y-2 pb-2 max-sm:before:pointer-events-none max-sm:before:absolute max-sm:before:-inset-x-4 max-sm:before:-top-8 max-sm:before:bottom-0 max-sm:before:-z-10 max-sm:before:bg-linear-to-t max-sm:before:from-background max-sm:before:from-75% max-sm:before:to-transparent sm:bottom-0 sm:pb-4">
          {voiceProblem && <FieldError className="rounded-md bg-card px-4 py-2 shadow-1">{voiceProblem}</FieldError>}
          <form
            ref={form}
            className="glass rounded-xl p-2 transition-shadow has-[textarea:focus-visible]:border-ring"
            onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
              event.preventDefault();
              send(text);
            }}
          >
            <div className="flex items-end gap-1">
              <MicButton disabled={busy} onWords={setText} onSay={send} onProblem={setVoiceProblem} />
              <textarea
                aria-label="Message to Genie"
                placeholder="What would you like to eat?"
                rows={1}
                maxLength={2000}
                enterKeyHint="send"
                className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 leading-6 placeholder:text-muted-foreground focus-visible:outline-none"
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event: KeyboardEvent) => {
                  // Enter also picks a word in an input method, such as Hindi's.
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  form.current?.requestSubmit();
                }}
              />
              <Button type="submit" size="icon" className="rounded-full" aria-label="Send" disabled={busy} focusableWhenDisabled>
                <ArrowUp aria-hidden="true" />
              </Button>
            </div>
            <div className="flex items-center justify-between gap-1">
              <PanelDrawer {...panel} />
              <VoiceOptions aloud={aloud} onAloud={setAloud} />
            </div>
          </form>
        </div>
        <div ref={end} className="max-sm:scroll-mb-16" />
      </div>
      <SidePanel {...panel} />
    </div>
  );
}
