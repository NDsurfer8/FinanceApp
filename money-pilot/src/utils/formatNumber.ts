// Utility function to remove commas for processing
export const removeCommas = (value: string): string => {
  if (!value) return "";
  return value.replace(/,/g, "");
};
