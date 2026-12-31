// Draws the finished post picture on a canvas. Browser only.
export type PostShape = "tall" | "square" | "story";

export const SHAPES: Record<PostShape, { label: string; width: number; height: number }> = {
  tall: { label: "Post", width: 1080, height: 1350 },
  square: { label: "Square", width: 1080, height: 1080 },
  story: { label: "Story or TikTok", width: 1080, height: 1920 },
};

const GREEN = "#174734";
const GOLD = "#f1c343";
const GAP = 8;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    // Without this the browser won't let the finished picture be saved.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Couldn't load the photo."));
    image.src = src;
  });
}

// Fills the box and trims whatever doesn't fit, evenly from both sides.
function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, color: string, font: string) {
  ctx.font = `800 38px ${font}`;
  const width = ctx.measureText(text).width + 52;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, width, 68, 16);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + 26, y + 36);
}

export function drawPost(
  canvas: HTMLCanvasElement,
  input: {
    shape: PostShape;
    photos: { image: HTMLImageElement; label: string | null }[];
    logo: HTMLImageElement;
    city: string | null;
    // The line under our name: how to reach us, or what we do on Google, which
    // can turn down a post with a phone number in it.
    tagline: string;
    font: string;
    // Just the photos, with Before and After on a pair: no name bar or city.
    plain?: boolean;
  }
) {
  const { width, height } = SHAPES[input.shape];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't make the picture.");
  ctx.imageSmoothingQuality = "high";

  // Phone apps cover the top and bottom of a story with buttons, so the
  // name bar sits higher there and labels stay clear of the edge.
  const story = input.shape === "story";
  const bar = input.plain ? 0 : story ? 420 : 190;
  const photoHeight = height - bar;
  const top = story ? 220 : 32;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // A story is narrow, so a pair is stacked; otherwise side by side.
  const count = input.photos.length;
  const stacked = story && count > 1;
  input.photos.forEach(({ image, label }, i) => {
    const w = stacked ? width : (width - GAP * (count - 1)) / count;
    const h = stacked ? (photoHeight - GAP * (count - 1)) / count : photoHeight;
    const x = stacked ? 0 : i * (w + GAP);
    const y = stacked ? i * (h + GAP) : 0;
    cover(ctx, image, x, y, w, h);
    if (label) {
      const isBefore = label === "Before";
      pill(
        ctx,
        label.toUpperCase(),
        x + 32,
        y + (stacked && i > 0 ? 32 : top),
        isBefore ? "#424b46" : GOLD,
        isBefore ? "#ffffff" : GREEN,
        input.font
      );
    }
  });

  if (input.plain) return;

  if (input.city) pill(ctx, `${input.city}, AZ`, 32, photoHeight - 100, "rgba(23,71,52,0.92)", "#ffffff", input.font);

  ctx.fillStyle = GREEN;
  ctx.fillRect(0, photoHeight, width, bar);
  const center = photoHeight + 95;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(40, center - 65, 130, 130, 20);
  ctx.clip();
  ctx.drawImage(input.logo, 40, center - 65, 130, 130);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 50px ${input.font}`;
  ctx.fillText("Valley Turf Revival", 200, center - 28);
  ctx.fillStyle = GOLD;
  ctx.font = `600 34px ${input.font}`;
  ctx.fillText(input.tagline, 200, center + 34);
}
