let hindi = localStorage.lang === "hi";
let capabilities, schema;
const t = (en, hi) => hindi ? hi : en;
const sections = [
  ["Citizen session and stock", "नागरिक सत्र और स्टॉक", "/api/"],
  ["Citizen search and accounts", "नागरिक खोज और खाते", "/citizen-api/"],
  ["Partner inventory and searches", "सहभागी दुकानों का स्टॉक और खोज", "/partner-api/"],
  ["Server health", "सर्वर की स्थिति", "/healthz"],
];
function render() {
  document.documentElement.lang = hindi ? "hi" : "en";
  document.getElementById("language").textContent = hindi ? "English" : "हिन्दी";
  for (const node of document.querySelectorAll("[data-en]")) node.textContent = t(node.dataset.en, node.dataset.hi);
  const providers = document.getElementById("providers");
  const routes = document.getElementById("routes");
  const missing = t("Unable to read server configuration. Refresh to retry.", "सर्वर की जानकारी नहीं मिली। फिर लोड करें।");
  providers.replaceChildren();
  if (capabilities) {
    const configured = t("Server credentials configured", "सर्वर पर क्रेडेंशियल सेट हैं");
    const disabled = t("Unconfigured", "कॉन्फ़िगर नहीं है");
    const rows = [
      ["Windows OCR", capabilities.windows_ocr_host ? t("Windows host · try a sample label in the walkthrough", "विंडोज़ होस्ट · डेमो में नमूना लेबल पढ़ें") : t("Requires a Windows host", "विंडोज़ होस्ट चाहिए")],
      ["Google Gemini", capabilities.gemini_configured ? configured : disabled],
      ["Meta WhatsApp", capabilities.whatsapp_configured ? configured : disabled]
    ];
    for (const [name, state] of rows) {
      const p = document.createElement("p");
      p.textContent = name + " · " + state;
      providers.append(p);
    }
  } else providers.textContent = missing;
  routes.replaceChildren();
  if (!schema) {routes.textContent = missing; return;}
  for (const [en, hi, prefix] of sections) {
    const details = document.createElement("details"), summary = document.createElement("summary");
    summary.textContent = t(en, hi); details.append(summary);
    const list = document.createElement("ul");
    for (const [path, methods] of Object.entries(schema.paths)) {
      if (!path.startsWith(prefix)) continue;
      for (const method of ["get","post","put","patch","delete"]) {
        if (!methods[method]) continue;
        const item = document.createElement("li");
        item.textContent = method.toUpperCase() + " " + path;
        list.append(item);
      }
    }
    details.append(list); routes.append(details);
  }
}
async function load(path) {
  try { const r=await fetch(path); return r.ok ? await r.json() : null; } catch {return null;}
}
document.getElementById("language").onclick = () => {
  hindi = !hindi; localStorage.lang = hindi ? "hi" : "en"; render();
};
Promise.all([load("/api/capabilities"), load("/openapi.json")]).then(([flags, spec]) => {
  capabilities=flags; schema=spec; render();
});
