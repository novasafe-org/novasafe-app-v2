#!/usr/bin/env node
/**
 * Package NovaSafe App for AWS Lambda (zip, no ECR).
 *
 * Usage:
 *   node scripts/package-lambda.mjs --env-file /path/to/.env
 */
import { execSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function applyEnvFile(envFilePath) {
  const text = readFileSync(envFilePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const withoutExport = trimmed.startsWith("export ")
      ? trimmed.slice("export ".length).trim()
      : trimmed;
    const eq = withoutExport.indexOf("=");
    if (eq === -1) continue;
    const key = withoutExport.slice(0, eq).trim();
    let value = withoutExport.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

const parseArgs = () => {
  const args = process.argv.slice(2);
  let output = join(repoRoot, "dist/lambda.zip");
  let envFile;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--output") {
      output = resolve(args[++i]);
    } else if (args[i] === "--env-file") {
      envFile = resolve(args[++i]);
    } else {
      console.error(`Unknown argument: ${args[i]}`);
      process.exit(1);
    }
  }

  if (!envFile) {
    console.error("Missing --env-file (merged production .env for Lambda)");
    process.exit(1);
  }
  if (!existsSync(envFile)) {
    console.error(`::error::Env file not found: ${envFile}`);
    process.exit(1);
  }

  return { output, envFile };
};

const run = (command, options = {}) => {
  console.log(`[lambda-package] $ ${command}`);
  execSync(command, { stdio: "inherit", ...options });
};

const BARE_RUNTIME_IMPORT =
  /\bfrom\s+['"](react|react-dom|react\/jsx-runtime|react\/jsx-dev-runtime)['"]|\bimport\s*\(\s*['"](react|react-dom)['"]\s*\)|\bimport\s+['"](react|react-dom)['"]/;

function collectJsFiles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectJsFiles(full, acc);
    else if (/\.(m?js|cjs)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

/** Lambda zip has no node_modules — server bundle must inline React. */
function assertReactBundled(serverDir) {
  const files = collectJsFiles(serverDir);
  const hits = [];
  for (const filePath of files) {
    const text = readFileSync(filePath, "utf8");
    if (BARE_RUNTIME_IMPORT.test(text)) {
      hits.push(filePath.replace(serverDir, "dist/server"));
    }
  }
  if (hits.length > 0) {
    console.error(
      `::error::SSR bundle still imports react as a package (Lambda has no node_modules):\n${hits.join("\n")}`,
    );
    process.exit(1);
  }
}

const assertPackage = (packageDir) => {
  const required = [
    join(packageDir, "dist/runtimes/lambda.mjs"),
    join(packageDir, "dist/runtimes/load-bundled-env.mjs"),
    join(packageDir, "dist/server/server.js"),
    join(packageDir, "dist/client"),
    join(packageDir, "package.json"),
    join(packageDir, ".env"),
  ];

  for (const filePath of required) {
    if (!existsSync(filePath)) {
      console.error(`::error::Lambda package missing: ${filePath}`);
      process.exit(1);
    }
  }

  if (existsSync(join(packageDir, "node_modules"))) {
    console.error("::error::Lambda package must not include node_modules");
    process.exit(1);
  }

  assertReactBundled(join(packageDir, "dist/server"));
};

const { output, envFile } = parseArgs();
applyEnvFile(envFile);

const stageDir = mkdtempSync(join(tmpdir(), "novasafe-app-lambda-"));
const packageDir = join(stageDir, "package");

try {
  run("pnpm build", { cwd: repoRoot, env: { ...process.env } });

  mkdirSync(join(packageDir, "dist/runtimes"), { recursive: true });
  cpSync(join(repoRoot, "dist/client"), join(packageDir, "dist/client"), { recursive: true });
  cpSync(join(repoRoot, "dist/server"), join(packageDir, "dist/server"), { recursive: true });
  cpSync(join(repoRoot, "bin/lambda.mjs"), join(packageDir, "dist/runtimes/lambda.mjs"));
  cpSync(join(repoRoot, "bin/load-bundled-env.mjs"), join(packageDir, "dist/runtimes/load-bundled-env.mjs"));
  writeFileSync(join(packageDir, ".env"), readFileSync(envFile, "utf8"), "utf8");
  writeFileSync(join(packageDir, "package.json"), JSON.stringify({ type: "module" }, null, 2));

  assertPackage(packageDir);

  mkdirSync(dirname(output), { recursive: true });
  rmSync(output, { force: true });
  run(`cd "${packageDir}" && zip -qr "${output}" .`);

  const zipSize = statSync(output).size;
  if (zipSize > 50 * 1024 * 1024) {
    console.error(`::error::Lambda zip is ${(zipSize / 1024 / 1024).toFixed(2)} MB — limit is 50 MB`);
    process.exit(1);
  }

  console.log(`[lambda-package] app → ${output} (${(zipSize / 1024 / 1024).toFixed(2)} MB)`);
} finally {
  rmSync(stageDir, { recursive: true, force: true });
}
