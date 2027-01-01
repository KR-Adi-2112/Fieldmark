import { build } from "esbuild";
import {
  mkdir,
  writeFile,
  readFile,
  copyFile,
  readdir,
} from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
if (
  !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
  !/^sb_publishable_[a-zA-Z0-9_-]{12,}$/.test(key)
)
  throw Error(
    "Provide https://PROJECTREF.supabase.co and a publishable key only. No demo fallback.",
  );
const out = "dist";
await mkdir(out, { recursive: true });
const files = [
  "index.html",
  "style.css",
  "192.png",
  "512.png",
  "app.webmanifest",
];
const approved = [...files, "app.js", "app.js.LEGAL.txt", "sw.js", "_headers"];
if ((await readdir(out)).some((n) => !approved.includes(n)))
  throw Error("Use an empty dist folder.");
for (const f of files) await copyFile("public/" + f, out + "/" + f);
const result = await build({
  entryPoints: ["public/app.js"],
  bundle: true,
  minify: true,
  format: "esm",
  target: ["safari16", "chrome110"],
  metafile: true,
  outfile: out + "/app.js",
  legalComments: "eof",
  define: { FIELD_URL: JSON.stringify(url), FIELD_KEY: JSON.stringify(key) },
  plugins: [
    {
      name: "production-service",
      setup(ctx) {
        ctx.onResolve({ filter: /^\.\/service\.mjs$/ }, () => ({
          path: resolve("server/client.mjs"),
        }));
      },
    },
  ],
});
if (
  Object.keys(result.metafile.inputs).some(
    (path) => path.endsWith("/week.mjs") || path.endsWith("/service.mjs"),
  ) ||
  !result.metafile.inputs["server/client.mjs"]
)
  throw Error("Unexpected production modules");
const body = await readFile("public/sw.js", "utf8");
await writeFile(
  out + "/sw.js",
  `const version="fieldmark-production-${randomUUID()}"\nconst files=${JSON.stringify(["./", ...files, "app.js"])}\n` +
    body.slice(body.indexOf("const shell")),
);
await writeFile(
  out + "/_headers",
  `/*
  Content-Security-Policy: default-src 'self'; connect-src 'self' ${url}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: geolocation=(), camera=(), microphone=()
/sw.js
  Cache-Control: no-cache
/app.js
  Cache-Control: no-cache
/
  Cache-Control: no-cache
`,
);
console.log(
  "Production build ready for local testing in dist/. Nothing deployed.",
);
