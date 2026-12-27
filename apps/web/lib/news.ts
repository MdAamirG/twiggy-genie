export type News = { order_id: string; /** How many messages came before it. */ after: number; text: string };
/** What an order did last takes the place of what it did before, where that stood (D132). */
export const withNews = (lines: News[], line: News) =>
  lines.some(({ order_id }) => order_id === line.order_id) ? lines.map((old) => (old.order_id === line.order_id ? { ...old, text: line.text } : old)) : [...lines, line];
