// Compiles the app here and packs one file for the server: .data/release/release.tgz
import { execFileSync, execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { build } from "esbuild";

const out = ".data/release";
const app = `${out}/app`;
rmSync(out, { recursive: true, force: true });
rmSync(".next/standalone", { recursive: true, force: true });
execSync("npm run build", { stdio: "inherit" });

cpSync(".next/standalone", app, { recursive: true, dereference: true });
cpSync(".next/static", `${app}/.next/static`, { recursive: true });
cpSync("public", `${app}/public`, { recursive: true });
cpSync("db", `${app}/db`, { recursive: true });

// The image library has a different system file for Linux.
const { version } = JSON.parse(readFileSync("node_modules/sharp/package.json", "utf8"));
mkdirSync(`${out}/linux`);
execSync(`npm install --prefix ${out}/linux --no-audit --no-fund --ignore-scripts --os=linux --cpu=x64 --libc=glibc sharp@${version}`, { stdio: "inherit" });
rmSync(`${app}/node_modules/@img`, { recursive: true, force: true });
cpSync(`${out}/linux/node_modules/@img`, `${app}/node_modules/@img`, { recursive: true });

await build({
  entryPoints: ["scripts/migrate.ts", "scripts/create-owner.ts"],
  outdir: `${app}/setup`,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["pg", "server-only"],
});

cpSync("deploy", out, { recursive: true });
execFileSync("tar", ["-czf", "release.tgz", "app", "Dockerfile", "compose.yml", "nginx.conf", "backup.sh", "restore-test.sh"], { cwd: out, stdio: "inherit" });
console.log(`Ready: ${out}/release.tgz`);
