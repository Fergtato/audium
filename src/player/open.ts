import { createStore, useStore } from "../lib/store";
export type Panel = "queue" | "lyrics";
/** `full`: the full-screen player. `panel`: what it shows in place of the artwork. `side`: the desktop side panel. */
const s = createStore<{ full: boolean; panel: Panel | null; side: Panel | null }>({ full: false, panel: null, side: null });
export const useOpen = () => useStore(s, (x) => x);
export const openPlayer = (panel: Panel | null = null) => s.set({ full: true, panel });
export const closePlayer = () => s.set({ full: false });
export const setPanel = (panel: Panel | null) => s.set({ panel });
export const toggleSide = (p: Panel) => s.set({ side: s.get().side === p ? null : p });
