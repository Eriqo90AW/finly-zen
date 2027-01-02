export function isTransferTransaction(t: { category?: string | null; category_name?: string | null }): boolean {
  return (t.category || t.category_name)?.trim().toLowerCase() === "internal";
}
