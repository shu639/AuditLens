import { cpSync, mkdirSync } from "node:fs";
mkdirSync("public", { recursive: true });
cpSync(
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "public/pdf.worker.min.mjs",
);
cpSync("node_modules/pdfjs-dist/cmaps", "public/cmaps", { recursive: true });
