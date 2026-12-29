import { control } from "./rtdb.mjs";
export const app = {};
export const db = {};
export const storage = {};
export const auth = {
  get currentUser() { const uid = control.uid(); return uid ? { uid, isAnonymous: false } : null; },
};
