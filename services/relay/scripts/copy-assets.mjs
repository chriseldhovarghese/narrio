import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const relayDir = resolve(scriptDir, "..");
const coverSkillSource = resolve(relayDir, "src/pipeline/cover/pixel-svg-animation.skill.md");

if (!existsSync(coverSkillSource)) {
  throw new Error(`Missing required cover art skill file: ${coverSkillSource}`);
}

const targets = [
  resolve(relayDir, "dist/services/relay/src/pipeline/cover/pixel-svg-animation.skill.md"),
  resolve(relayDir, "dist/src/pipeline/cover/pixel-svg-animation.skill.md"),
  resolve(relayDir, "dist/pipeline/cover/pixel-svg-animation.skill.md")
];

for (const target of targets) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(coverSkillSource, target);
}
