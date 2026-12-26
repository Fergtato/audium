// Puts the last theme on the page before first paint. Written by useTheme in src/shell.tsx.
(function () {
  try {
    var t = JSON.parse(localStorage.getItem("audium.theme") || "null");
    if (!t) return;
    if (t.follow) t = matchMedia("(prefers-color-scheme: dark)").matches ? t.dark : t.light;
    var el = document.documentElement;
    for (var k in t.vars) el.style.setProperty(k, t.vars[k]);
    for (var a in t.attrs) el.setAttribute(a, t.attrs[a]);
    el.style.colorScheme = t.mode;
  } catch (e) {}
})();
