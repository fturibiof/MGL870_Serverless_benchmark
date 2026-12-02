/**
 * build.mjs  —  bundles each Lambda handler into a separate ZIP file.
 *
 * Run:  node build.mjs
 * Output: dist/<handler-name>.zip  (referenced by Terraform artifact_path)
 *
 * esbuild is used instead of tsc because it:
 *  - Produces a single JS file per handler (no node_modules in ZIP)
 *  - Is 10-100x faster than tsc for bundling
 *  - Excludes unused code (tree-shaking)
 *
 * AWS SDK v3 packages are excluded from the bundle because Lambda's Node.js 22
 * runtime ships with @aws-sdk pre-installed — bundling them would only add size.
 */

import { build } from "esbuild";
import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const OUT_DIR = "dist";

const handlers = [
  { name: "order-handler",     entry: "src/handlers/order-handler.ts" },
  { name: "inventory-handler", entry: "src/handlers/inventory-handler.ts" },
  { name: "payment-handler",   entry: "src/handlers/payment-handler.ts" },
];

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });

for (const { name, entry } of handlers) {
  const outfile = resolve(OUT_DIR, `${name}.mjs`);
  const zipfile = resolve(OUT_DIR, `${name}.zip`);

  await build({
    entryPoints: [entry],
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    outfile,
    // Exclude AWS SDK — available in the Lambda runtime already
    external: [
      "@aws-sdk/*",
      "@smithy/*",
    ],
    sourcemap: false,
    minify: false, // keep readable for debugging; enable in prod
  });

  // Create the ZIP Lambda expects
  execSync(`zip -j ${zipfile} ${outfile}`, { stdio: "inherit" });
  console.log(`✓  ${name}.zip`);
}
