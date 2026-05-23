import { build } from "esbuild";
import { copyFileSync, existsSync, rmSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(__dirname, "dist");

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

await build({
  entryPoints: [resolve(__dirname, "src/index.ts")],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: resolve(distDir, "index.js"),
  sourcemap: true,
  logLevel: "info",
  banner: {
    js: [
      "import { createRequire as __nrCreateRequire } from 'node:module';",
      "import { fileURLToPath as __nrFileURLToPath } from 'node:url';",
      "import { dirname as __nrDirname } from 'node:path';",
      "const require = __nrCreateRequire(import.meta.url);",
      "const __filename = __nrFileURLToPath(import.meta.url);",
      "const __dirname = __nrDirname(__filename);"
    ].join("\n")
  },
  external: [
    "firebase-admin",
    "firebase-admin/app",
    "firebase-admin/firestore",
    "firebase-admin/storage",
    "firebase-functions",
    "firebase-functions/v2/https",
    "firebase-functions/v2/firestore",
    "firebase-functions/v2/storage",
    "@google-cloud/vertexai",
    "@google/genai",
    "@google-cloud/vision",
    "pdf-parse",
    "pdfjs-dist",
    "pdfjs-dist/legacy/build/pdf.mjs",
    "@napi-rs/canvas",
    "openai",
    "epub2",
    "chardet",
    "htmlparser2"
  ]
});

const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf-8"));
const deployPkg = {
  name: pkg.name,
  version: pkg.version,
  private: true,
  type: "module",
  main: "index.js",
  engines: { node: "20" },
  dependencies: {
    "firebase-admin": pkg.dependencies["firebase-admin"],
    "firebase-functions": pkg.dependencies["firebase-functions"],
    "@google-cloud/vertexai": "^1.10.0",
    "@google/genai": "^1.46.0",
    "@google-cloud/vision": "^4.3.2",
    "pdf-parse": "^1.1.1",
    "pdfjs-dist": pkg.dependencies["pdfjs-dist"] ?? "^4.10.38",
    "@napi-rs/canvas": pkg.dependencies["@napi-rs/canvas"] ?? "^0.1.78",
    "openai": pkg.dependencies.openai,
    "epub2": pkg.dependencies.epub2,
    "chardet": pkg.dependencies.chardet,
    "htmlparser2": pkg.dependencies.htmlparser2
  }
};
writeFileSync(resolve(distDir, "package.json"), JSON.stringify(deployPkg, null, 2));

for (const envFileName of [".env", ".env.local"]) {
  const source = resolve(__dirname, envFileName);
  if (existsSync(source)) {
    copyFileSync(source, resolve(distDir, envFileName));
  }
}

const coverSkillSource = resolve(__dirname, "../services/relay/src/pipeline/cover/pixel-svg-animation.skill.md");
if (!existsSync(coverSkillSource)) {
  throw new Error(`Missing required cover art skill file: ${coverSkillSource}`);
}
copyFileSync(coverSkillSource, resolve(distDir, "pixel-svg-animation.skill.md"));

console.log("→ installing runtime dependencies in dist/...");
execSync("npm install --omit=dev --no-audit --no-fund --loglevel=error", {
  cwd: distDir,
  stdio: "inherit"
});

console.log("✓ functions bundle ready at", resolve(distDir, "index.js"));
