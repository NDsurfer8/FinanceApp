// i18next, for tests/regressionsStartupCoverage: returns the key with its values, so texts stay comparable.
const i18next = { language: "en", t: (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key), use() { return this; }, init: async () => {}, on() {}, changeLanguage: async () => {} };
export default i18next;
export const t = i18next.t;
