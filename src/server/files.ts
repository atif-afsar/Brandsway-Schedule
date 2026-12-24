import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { Fail } from "./http";

/** A private folder. Files are only ever sent out after a permission check. */
const root = () => resolve(/* turbopackIgnore: true */ process.env.UPLOADS_DIR ?? ".data/uploads");
const NAME = /^[0-9a-f-]{36}\.webp$/;

function pathOf(name: string) {
  if (!NAME.test(name)) throw new Error("Unexpected file name");
  return join(/* turbopackIgnore: true */ root(), name);
}

/** Redraws the picture at a sensible size. This also removes location data and anything hidden in the file. */
export async function saveImage(file: Buffer, maxSide: number): Promise<string> {
  let picture: Buffer;
  try {
    const image = sharp(file, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format ?? "")) throw new Error("Unsupported format");
    picture = await image
      .rotate()
      .resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
  } catch {
    throw new Fail("BAD_IMAGE");
  }
  const name = `${randomUUID()}.webp`;
  await mkdir(root(), { recursive: true });
  await writeFile(pathOf(name), picture);
  return name;
}

export const readImage = (name: string) => readFile(pathOf(name));
export const removeImage = (name: string) => rm(pathOf(name), { force: true });
