/** A message that another page wants said to Genie. Kept in memory and never in the address, or a link from anyone could speak for the user (D134). */
let waiting: string | undefined;
export const askLater = (message: string) => {
  waiting = message;
};
export function takeAsk() {
  const message = waiting;
  waiting = undefined;
  return message;
}
