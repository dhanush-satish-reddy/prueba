// =====================================================
// Prueba · translations
// Loads i18n/<code>.json and fills every element that has
// data-i18n="key" (text) or data-i18n-placeholder="key".
// English is always loaded as a fallback for missing keys.
// =====================================================

const I18N = (function () {
  let fallback = {};
  let strings = {};
  let current = "en";

  async function loadFile(code) {
    const res = await fetch("i18n/" + code + ".json", { cache: "no-cache" });
    if (!res.ok) throw new Error("missing language file: " + code);
    return res.json();
  }

  function lookup(obj, key) {
    return key.split(".").reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj);
  }

  // t("chat.send") or t("errors.x", { n: 3 })
  function t(key, vars) {
    let value = lookup(strings, key);
    if (value === undefined) value = lookup(fallback, key);
    if (value === undefined) return key;
    if (vars && typeof value === "string") {
      Object.keys(vars).forEach((v) => {
        value = value.split("{" + v + "}").join(vars[v]);
      });
    }
    return value;
  }

  function apply(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
    });
    document.documentElement.lang = current;
    document.title = t("app.pageTitle");
  }

  async function setLanguage(code) {
    try {
      strings = code === "en" ? fallback : await loadFile(code);
      current = code;
    } catch (e) {
      console.warn(e);
      strings = fallback;
      current = "en";
    }
    apply();
    return current;
  }

  async function init(code) {
    fallback = await loadFile("en");
    return setLanguage(code);
  }

  return {
    init,
    setLanguage,
    t,
    apply,
    get lang() {
      return current;
    },
  };
})();
