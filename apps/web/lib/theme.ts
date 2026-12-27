/** The visitor's own choice. Without it the system decides. The server reads it too, so the first paint is already right. */
export const THEME_COOKIE = "theme";
export type Theme = "light" | "dark";
export const themeOf = (value: string | undefined): Theme | undefined => (value === "light" || value === "dark" ? value : undefined);
