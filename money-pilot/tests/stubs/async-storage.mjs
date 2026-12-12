// Phone storage for tests: kept in memory. A test can make writes fail.
const store = new Map();
export const storageControl = { failWrites: false, clear: () => store.clear() };
const AsyncStorage = {
  getItem: async (key) => (store.has(key) ? store.get(key) : null),
  setItem: async (key, value) => {
    if (storageControl.failWrites) throw new Error("storage full");
    store.set(key, String(value));
  },
  removeItem: async (key) => {
    store.delete(key);
  },
  multiRemove: async (keys) => keys.forEach((key) => store.delete(key)),
  getAllKeys: async () => [...store.keys()],
};
export default AsyncStorage;
