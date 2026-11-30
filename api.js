// =====================================================
// Prueba · connection to the Cloudflare Worker
// The Groq key is NOT here. It lives only in the Worker.
// =====================================================

const API = (function () {
  // Your Worker address (no slash at the end).
  const API_URL = "https://prueba-api.dhanushreddy200293.workers.dev";
  const TIMEOUT_MS = 45000;

  function apiError(code) {
    const err = new Error(code);
    err.code = code;
    return err;
  }

  async function post(path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetch(API_URL + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      throw apiError(e.name === "AbortError" ? "timeout" : "network");
    } finally {
      clearTimeout(timer);
    }

    let data = {};
    try {
      data = await res.json();
    } catch (e) {
      /* ignore: handled below */
    }
    if (!res.ok || data.error) throw apiError(data.error || "server_error");
    return data;
  }

  return {
    chat: (body) => post("/chat", body),
    debrief: (body) => post("/debrief", body),
  };
})();
