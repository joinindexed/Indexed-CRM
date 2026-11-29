// Bundles index.html + css + js into one self-contained file.
//   node build.js          → dist/index.html       (production: Supabase config, blank template)
//   node build.js --demo   → dist/demo.html        (offline demo: no backend, starting data inlined)
const fs = require("fs");
const demo = process.argv.includes("--demo");
let html = fs.readFileSync("index.html", "utf8");
const js = (f) => {
  if (demo && f === "js/config.js") return 'window.CRM_CONFIG = { supabaseUrl: "", anonKey: "" };';
  if (demo && f === "js/seed.js") return "window.SEED = " + fs.readFileSync("data/starting-data.json", "utf8") + ";";
  return fs.readFileSync(f, "utf8");
};
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${fs.readFileSync(f, "utf8")}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${js(f).replace(/<\/script/g, "<\\/script")}\n</script>`);
fs.mkdirSync("dist", { recursive: true });
const out = demo ? "dist/demo.html" : "dist/index.html";
fs.writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0) + " KB");
