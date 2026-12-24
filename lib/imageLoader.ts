// Used by every next/image (next.config.ts, images.loaderFile).
import { photoSrc } from "@/lib/imageSizes";

export default function imageLoader({ src, width }: { src: string; width: number }): string {
  return photoSrc(src, width);
}
