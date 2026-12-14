// A category renamed or deleted (its entries moved to another) while a form
// that has it chosen is open underneath (the Add form, with the category
// screen as a step in the same sheet). The form takes the change when it
// is back in front, so saving never writes the old name back.

let last: { from: string[]; to: string } | null = null;

/** Said by the category screen when it moves a category's entries. */
export const noteCategoryMove = (from: string[], to: string) => {
  last = { from, to };
};

/** The category a form should now show, for the one it had. */
export const categoryAfterMove = (current: string): string | null => {
  if (!last || !current || !last.from.includes(current)) return null;
  return last.to;
};
