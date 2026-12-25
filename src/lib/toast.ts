import { createStore, useStore } from "./store";
interface T { id: number; text: string; action?: { label: string; run: () => void } }
const store = createStore<{ t: T | null }>({ t: null });
let timer = 0;
export function toast(text: string, action?: T["action"]) {
  store.set({ t: { id: Date.now(), text, action } });
  clearTimeout(timer);
  timer = window.setTimeout(() => store.set({ t: null }), action ? 6000 : 2800);
}
export const clearToast = () => store.set({ t: null });
export const useToast = () => useStore(store, (s) => s.t);
export const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong.");
