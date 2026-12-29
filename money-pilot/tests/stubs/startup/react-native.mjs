// react-native, for tests/regressionsStartupCoverage: only what the startup services touch.
const appStateListeners = new Set();
export const Platform = { OS: "ios", select: (o) => o.ios ?? o.default };
export const AppState = {
  currentState: "active",
  addEventListener: (_type, cb) => { appStateListeners.add(cb); return { remove: () => appStateListeners.delete(cb) }; },
  /** Test hook: the app comes back to the foreground (or goes away). */
  __emit: (state) => { AppState.currentState = state; for (const cb of [...appStateListeners]) cb(state); },
};
export const Alert = { alert: () => {} };
export const Linking = { openURL: async () => {} };
export default { Platform, AppState, Alert, Linking };
