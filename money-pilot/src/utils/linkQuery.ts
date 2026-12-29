// The query of an app link (budgetgeek://quick-add?text=Costco%2047.82),
// read by hand: React Native's URLSearchParams has no get(). A part that
// cannot be decoded is read as empty, never thrown.
export const readLinkQuery = (query: string): Map<string, string> => {
  const read = (part: string) => {
    try {
      return decodeURIComponent(part.replace(/\+/g, " "));
    } catch {
      return "";
    }
  };
  return new Map(
    query
      .split("&")
      .filter(Boolean)
      .map((pair) => {
        const at = pair.indexOf("=");
        return at < 0
          ? ([read(pair), ""] as [string, string])
          : ([read(pair.slice(0, at)), read(pair.slice(at + 1))] as [string, string]);
      })
  );
};
