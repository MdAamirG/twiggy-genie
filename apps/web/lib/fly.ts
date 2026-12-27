/** Marks the cart buttons in the header. Only one of them is visible at a time. */
export const CART_TARGET = "data-cart-target";

/** The photo of a dish hops from where it was added into the cart button. Only a picture of what has happened: the cart itself says the same in words. */
export function flyToCart(from: Element | null | undefined) {
  if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const target = [...document.querySelectorAll(`[${CART_TARGET}]`)].find((element) => element.getClientRects().length > 0);
  if (!target) return;
  const [start, end] = [from.getBoundingClientRect(), target.getBoundingClientRect()];
  const size = 56;
  const copy = from.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    ...{ position: "fixed", zIndex: "60", pointerEvents: "none", margin: "0", objectFit: "cover", borderRadius: "50%" },
    ...{ width: `${size}px`, height: `${size}px`, left: `${start.x + start.width / 2 - size / 2}px`, top: `${start.y + start.height / 2 - size / 2}px` },
  });
  document.body.append(copy);
  const [x, y] = [end.x + end.width / 2 - (start.x + start.width / 2), end.y + end.height / 2 - (start.y + start.height / 2)];
  copy
    .animate(
      [
        { transform: "translate(0, 0) scale(1.1)", opacity: 1 },
        { transform: `translate(${x * 0.55}px, ${Math.min(y, 0) * 0.6 - 72}px) scale(0.9)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x}px, ${y}px) scale(0.2)`, opacity: 0.4 },
      ],
      { duration: 560, easing: "cubic-bezier(0.4, 0, 0.3, 1)" },
    )
    .finished.finally(() => copy.remove())
    .catch(() => {});
}
