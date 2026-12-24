// Makes the small copies of the website's own pictures. Run after adding
// or changing anything in public/images:
//   node scripts/size-images.mjs
// lib/imageSizes.test.ts fails if a copy is missing.
import { mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import widths from "../lib/photoWidths.json" with { type: "json" };

const ROOT = "public/images";

for (const file of await readdir(ROOT, { recursive: true })) {
  const path = file.replaceAll("\\", "/");
  if (path.startsWith("sized/") || !/\.(jpe?g|png|webp)$/i.test(path)) continue;
  for (const width of widths) {
    const out = join(ROOT, "sized", String(width), `${path}.webp`);
    await mkdir(dirname(out), { recursive: true });
    await sharp(join(ROOT, path)).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 72 }).toFile(out);
  }
  console.log(path);
}
