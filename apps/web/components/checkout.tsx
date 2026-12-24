"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAddressForm } from "@/components/address";
import { useCart } from "@/components/cart";
import { PreviewCard } from "@/components/preview-card";
import { Member, useSession } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { type Preview, rupees } from "@/lib/cart";
import { changesBetween, contentOf } from "@/lib/checkout";

export const CheckoutPage = () => <Member>{(profile) => <Checkout profile={profile} />}</Member>;

type Shown = Preview & { needs_acknowledgement: boolean; acknowledgement_reasons: string[] };

/** Why there is nothing to order as it stands, for a shopper. The API's messages are written for a model (D83). */
function refusalOf({ code, message }: ApiError) {
  if (code === "CART_EMPTY") return "Your cart is empty, so there is nothing to order.";
  if (code === "ADDRESS_REQUIRED") return "We need an address to deliver to.";
  if (code === "CART_BLOCKED") return "Something in your cart can’t be ordered. Open the cart to see why, and remove it to go on.";
  return message;
}

/** The exact order, and the button that places it. Pressing that button is the consent (D83). */
function Checkout({ profile }: { profile: Profile }) {
  const { setProfile } = useSession();
  const { cart, setCart, refresh, openCart } = useCart();
  const openAddress = useAddressForm();
  const router = useRouter();
  const [preview, setPreview] = useState<Shown>();
  const [problem, setProblem] = useState<ApiError>();
  /** What is new in this preview, when it took the place of another. */
  const [news, setNews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [agreeing, setAgreeing] = useState(false);
  const agree = useRef<HTMLDivElement>(null);
  /** `content` is the cart that the latest answer was about, and undefined until there is one. */
  const latest = useRef({ call: 0, preview: undefined as Shown | undefined, content: undefined as string | undefined });
  /** Whether the order may have been placed without our hearing of it. The preview stays then, because pressing it again tells. */
  const unsure = preview !== undefined && problem !== undefined;
  const content = cart && contentOf(cart);
  const current = useRef(content);
  useEffect(() => {
    current.current = content;
  });

  /** Gets a new preview. It is only shown: placing it takes another press. */
  const look = useCallback(
    async (reason?: string) => {
      const call = ++latest.current.call;
      try {
        const next = await callApi<Shown>("POST", "/api/orders/preview");
        if (call !== latest.current.call) return;
        const before = latest.current.preview;
        const changes = before ? changesBetween(before, next) : [];
        latest.current = { call, preview: next, content: contentOf(next) };
        setNews([...(reason ? [reason] : []), ...changes]);
        setPreview(next);
        setProblem(undefined);
        setAgreeing(false);
        setCart(next);
      } catch (thrown) {
        if (call !== latest.current.call) return;
        const refusal = thrown as ApiError;
        if (refusal.code === "UNAUTHORIZED") return setProfile(null);
        latest.current.content = current.current ?? "";
        setPreview(undefined);
        setProblem(refusal);
        if (refusal.code === "ADDRESS_REQUIRED") openAddress();
        else void refresh();
      }
    },
    [setCart, refresh, setProfile],
  );
  useEffect(() => void look(), [look, profile.city, profile.address]);
  // Changed in the drawer, or by an assistant and seen on returning to the page.
  useEffect(() => {
    if (content && latest.current.content !== undefined && content !== latest.current.content && !busy && !unsure) void look();
  }, [content]);

  async function place({ confirmation_id, total }: Shown, acknowledged: boolean) {
    if (busy) return;
    setBusy(true);
    setNews([]);
    setProblem(undefined);
    try {
      const { order_id } = await callApi<{ order_id: string }>("POST", "/api/orders", { confirmation_id, ...(acknowledged && { acknowledge_total: total }) });
      return arrive(order_id);
    } catch (thrown) {
      const refusal = thrown as ApiError;
      // Pressed twice, or the first answer got lost: the order is there.
      if (refusal.code === "CONFIRMATION_USED" && refusal.details.order_id) return arrive(refusal.details.order_id);
      if (refusal.code === "UNAUTHORIZED") return setProfile(null);
      if (refusal.code === undefined) setProblem(new ApiError("We lost the connection, so we don’t know whether your order went through. Press again to find out: it is never ordered twice."));
      else await look(refusal.code === "CONFIRMATION_EXPIRED" ? "You took a while, so we checked everything again." : "Something changed since you looked.");
    }
    setBusy(false);
  }
  function arrive(order_id: string) {
    void refresh();
    router.replace(`/orders/${order_id}`); // the browser's back button skips this page, whose cart is gone
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
      <h1 className="max-w-[14ch] text-5xl leading-[0.95] font-extrabold sm:text-7xl">Check your order</h1>
      <div className="mt-6 max-w-lg space-y-5">
        <div role="status">
          {!preview && !problem && <p>Checking prices and your address…</p>}
          {news.length > 0 && preview && (
            <div className="space-y-1 border-l-4 border-primary pl-4">
              {news.map((line) => (
                <p key={line}>{line}</p>
              ))}
              <p className="font-semibold">Nothing is ordered yet.</p>
            </div>
          )}
        </div>
        {preview && (
          <PreviewCard preview={preview}>
            {agreeing ? (
              <div ref={agree} tabIndex={-1} className="space-y-3 border-t-2 border-current pt-4 outline-none">
                <p className="text-lg font-semibold">
                  {preview.acknowledgement_reasons.some((reason) => reason.includes("budget")) && profile.budget !== null
                    ? `This is above your budget of ${rupees(profile.budget)}.`
                    : "This is a large order."}{" "}
                  Is {rupees(preview.total)} right?
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} focusableWhenDisabled onClick={() => void place(preview, true)}>
                    Place it for {rupees(preview.total)}
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => setAgreeing(false)}>
                    Go back
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                className="h-13 w-full text-lg"
                disabled={busy}
                focusableWhenDisabled
                onClick={() => {
                  if (!preview.needs_acknowledgement) return void place(preview, false);
                  setAgreeing(true);
                  requestAnimationFrame(() => agree.current?.focus());
                }}
              >
                Place order · {rupees(preview.total)}
              </Button>
            )}
            <p className="text-sm">No payment is taken, and the delivery is simulated: no food comes to your door.</p>
          </PreviewCard>
        )}
        <FieldError>{problem && refusalOf(problem)}</FieldError>
        <div className="flex flex-wrap gap-2">
          {problem?.code === "ADDRESS_REQUIRED" && <Button onClick={openAddress}>Add your address</Button>}
          {problem && problem.code === undefined && !preview && <Button onClick={() => void look()}>Try again</Button>}
          {problem?.code === "CART_EMPTY" ? (
            <Link href="/" className={buttonVariants()}>
              See restaurants
            </Link>
          ) : (
            <Button variant="outline" onClick={openCart}>
              Change the cart
            </Button>
          )}
          {preview && (
            <Button variant="outline" onClick={openAddress}>
              Change the address
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}
