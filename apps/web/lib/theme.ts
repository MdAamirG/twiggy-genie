import { useSyncExternalStore } from "react";

/** The visitor's own choice. Without it the system decides. The server reads it too, so the first paint is already right. */
export const THEME_COOKIE = "theme";
export type Theme = "light" | "dark";
export const themeOf = (value: string | undefined): Theme | undefined => (value === "light" || value === "dark" ? value : undefined);

const CHANGED = "twiggy-theme";
const system = () => matchMedia("(prefers-color-scheme: dark)");
const isDark = () => {
  const { classList } = document.documentElement;
  return classList.contains("dark") || (!classList.contains("light") && system().matches);
};

function subscribe(changed: () => void) {
  const media = system();
  media.addEventListener("change", changed);
  addEventListener(CHANGED, changed);
  return () => {
    media.removeEventListener("change", changed);
    removeEventListener(CHANGED, changed);
  };
}

/** Whether the page is dark now. Undefined until the browser has said so. */
export const useDark = () => useSyncExternalStore<boolean | undefined>(subscribe, isDark, () => undefined);

/** Choosing what the system says anyway means following it again. */
export function setDark(dark: boolean) {
  const { classList } = document.documentElement;
  classList.remove("light", "dark");
  const follows = system().matches === dark;
  if (!follows) classList.add(dark ? "dark" : "light");
  document.cookie = `${THEME_COOKIE}=${dark ? "dark" : "light"}; path=/; max-age=${follows ? 0 : 365 * 24 * 60 * 60}; samesite=lax`;
  dispatchEvent(new Event(CHANGED));
}
