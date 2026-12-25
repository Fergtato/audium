import { useEffect, useMemo, useState } from "react";
import { applyTheme, BUILTIN_THEMES, loadThemeCatalog, pickThemeId, resolveTheme, type Theme } from "@cortex/ui";
import { usePrefs } from "./lib/prefs";
import { writeJson } from "./lib/store";

/** Puts the chosen Cortex theme on <html> and caches it for boot.js, so a reload doesn't flash. */
export function ThemeApplier() {
  const prefs = usePrefs().theme;
  const [themes, setThemes] = useState<Record<string, Theme>>(BUILTIN_THEMES);
  const [dark, setDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const known = (id?: string) => !id || !!themes[id];
  const waiting = !known(prefs.themeId) || !known(prefs.pair?.light) || !known(prefs.pair?.dark);
  useEffect(() => { if (waiting) void loadThemeCatalog().then(setThemes); }, [waiting]);
  useEffect(() => { const m = matchMedia("(prefers-color-scheme: dark)"); const f = () => setDark(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  const look = useMemo(() => {
    const at = (d: boolean) => resolveTheme(themes[pickThemeId(themes, prefs, d)] ?? BUILTIN_THEMES.dark, prefs);
    return { now: at(dark), cache: prefs.follow ? { follow: true, light: at(false), dark: at(true) } : at(dark) };
  }, [themes, prefs, dark]);
  useEffect(() => {
    if (waiting && themes === BUILTIN_THEMES) return;
    applyTheme(look.now);
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg-200").trim();
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
    writeJson("audium.theme", look.cache);
  }, [look, waiting]);
  return null;
}
