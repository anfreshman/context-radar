import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = import.meta.dirname;
const scriptsDir = path.join(root, "scripts");
mkdirSync(scriptsDir, { recursive: true });

const nodeEntries = [
  ["src/mcp-server.ts", "scripts/mcp-server.mjs"],
  ["src/worker-runner.ts", "scripts/worker-runner.mjs"],
  ["src/hooks/session-start.ts", "scripts/hook-session-start.mjs"],
  ["src/hooks/session-stop.ts", "scripts/hook-session-stop.mjs"],
  ["src/cli-sync.ts", "scripts/sync-now.mjs"],
  ["src/google-auth.ts", "scripts/google-login.mjs"],
  ["src/preview-server.ts", "scripts/preview-server.mjs"],
];

for (const [entry, outfile] of nodeEntries) {
  await build({
    entryPoints: [path.join(root, entry)],
    outfile: path.join(root, outfile),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    external: ["node:*"],
    sourcemap: false,
    minify: false,
  });
}

const uiBundle = await build({
  entryPoints: [path.join(root, "ui/main.ts")],
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  write: false,
  minify: true,
});

const jsCode = uiBundle.outputFiles[0].text;
const cssCode = readFileSync(path.join(root, "ui/styles.css"), "utf8");
const template = readFileSync(path.join(root, "ui/index.html"), "utf8");
const singleHtml = template
  .replace("<!-- INLINE_CSS -->", () => `<style>${cssCode}</style>`)
  .replace("<!-- INLINE_JS -->", () => `<script>${jsCode.replaceAll("</script>", "<\\/script>")}</script>`);

writeFileSync(path.join(scriptsDir, "dashboard.html"), singleHtml, "utf8");
console.log(`Built ${nodeEntries.length} scripts + scripts/dashboard.html (${singleHtml.length} bytes)`);
