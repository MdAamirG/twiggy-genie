import type { Profile } from "@/lib/api";
import { rupees } from "@/lib/cart";

const DIET: Record<string, string | undefined> = { veg: "Veg", jain: "Jain", eggetarian: "No meat or fish" };
const plain = (allergen: string) => allergen.replaceAll("_", " ");

type Facts = {
  profile: Pick<Profile, "diet" | "allergens">;
  /** Said in this chat, on top of the profile's. */
  avoiding?: string[];
  /** The most a dish or an order may cost, if that was kept. */
  under?: number | null;
  minutes?: number;
};

/** Why something fits this user, in a few words each. Core has already checked all of it: search and preview return nothing unsafe. This only says so. */
export const whyFits = ({ profile, avoiding = [], under, minutes }: Facts) => [
  ...(DIET[profile.diet] ? [DIET[profile.diet]!] : []),
  ...[...new Set([...profile.allergens, ...avoiding])].map((key) => `No ${plain(key)}`),
  ...(under ? [`Under ${rupees(under)}`] : []),
  ...(minutes === undefined ? [] : [`${minutes} min`]),
];
