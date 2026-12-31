"use client";

import { useEffect, useRef, useState } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import { CAPTION_COUNT, LINK_IN_BIO, POST_PLACES, postCaption, postLink, postTagline, type PostPlace } from "@/lib/postCaption";
import { SHAPES, drawPost, loadImage, type PostShape } from "./drawPost";

const BEST_SHAPE: Record<PostPlace, PostShape> = {
  facebook: "tall",
  instagram: "tall",
  tiktok: "story",
  nextdoor: "square",
  google: "square",
};

export default function PostMaker({
  images,
  city,
}: {
  images: { url: string; label: string | null }[];
  city: string | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // What the preview was drawn from, so the plain copy can be too.
  const drawn = useRef<Parameters<typeof drawPost>[1] | null>(null);
  const [place, setPlace] = useState<PostPlace>("facebook");
  const [shape, setShape] = useState<PostShape>("tall");
  const [showCity, setShowCity] = useState(true);
  const [variant, setVariant] = useState(0);
  // What was typed over the suggestion; null while it's untouched.
  const [edited, setEdited] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const caption =
    edited ?? postCaption({ place, city: showCity ? city : null, isPair: images.length > 1, variant });

  useEffect(() => {
    let current = true;
    Promise.all([loadImage("/branding/logo.png"), ...images.map((i) => loadImage(i.url))])
      .then(async ([logo, ...photos]) => {
        await document.fonts.ready;
        if (!current || !canvas.current) return;
        drawn.current = {
          shape,
          logo,
          photos: photos.map((image, i) => ({ image, label: images[i].label })),
          city: showCity ? city : null,
          tagline: postTagline(place),
          font: getComputedStyle(document.body).fontFamily || "Arial, sans-serif",
        };
        drawPost(canvas.current, drawn.current);
        setReady(true);
      })
      .catch((error: unknown) => {
        if (current) setMessage({ text: error instanceof Error ? error.message : "Couldn't make the picture.", bad: true });
      });
    return () => {
      current = false;
    };
  }, [images, shape, city, showCity, place]);

  function choosePlace(next: PostPlace) {
    setPlace(next);
    setShape(BEST_SHAPE[next]);
    setEdited(null);
    setMessage(null);
  }

  async function makeFile(plain = false): Promise<File> {
    let source = canvas.current;
    if (plain && drawn.current) {
      source = document.createElement("canvas");
      drawPost(source, { ...drawn.current, plain: true });
    }
    const blob = await new Promise<Blob | null>((resolve) => {
      if (source) source.toBlob(resolve, "image/jpeg", 0.92);
      else resolve(null);
    });
    if (!blob) throw new Error("Couldn't make the picture.");
    if (plain) return new File([blob], images.length > 1 ? "before-and-after.jpg" : "turf.jpg", { type: "image/jpeg" });
    const where = city ? `-${city.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : "";
    return new File([blob], `valley-turf-revival${where}-${place}.jpg`, { type: "image/jpeg" });
  }

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ text: done });
    } catch {
      setMessage({ text: "Couldn't copy. Select the text and copy it yourself.", bad: true });
    }
  }

  async function download(plain = false) {
    try {
      const file = await makeFile(plain);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage({ text: "Picture downloaded." });
    } catch {
      setMessage({ text: "Couldn't make the picture. Try again.", bad: true });
    }
  }

  // Phones: opens the share sheet with the picture attached. Many apps drop
  // the text, so the caption is copied too.
  async function share() {
    try {
      const file = await makeFile();
      if (!navigator.canShare?.({ files: [file] })) {
        await download();
        return;
      }
      await navigator.clipboard?.writeText(caption).catch(() => undefined);
      await navigator.share({ files: [file], text: caption });
      setMessage({ text: "The caption is copied too, in case the app didn't bring it over." });
    } catch (error) {
      // Closing the share sheet isn't a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage({ text: "Couldn't share. Download the picture instead.", bad: true });
    }
  }

  const chip = (on: boolean) => buttonClass(on ? "primary" : "secondary", "sm");
  const { width, height } = SHAPES[shape];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <canvas
          ref={canvas}
          width={width}
          height={height}
          role="img"
          aria-label="Preview of the post picture"
          className={`mx-auto block h-auto max-h-[75vh] w-auto max-w-full rounded-xl bg-[#f5f4ef] ${ready ? "" : "animate-pulse"}`}
        />
      </Card>

      <div className="space-y-6">
        <Card title="Where is it going?">
          <div className="flex flex-wrap gap-2">
            {POST_PLACES.map((p) => (
              <button key={p.value} type="button" aria-pressed={place === p.value} onClick={() => choosePlace(p.value)} className={chip(place === p.value)}>
                {p.label}
              </button>
            ))}
          </div>
        </Card>

        <Card title="Picture">
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(SHAPES) as PostShape[]).map((key) => (
              <button key={key} type="button" aria-pressed={shape === key} onClick={() => setShape(key)} className={chip(shape === key)}>
                {SHAPES[key].label}
              </button>
            ))}
            {city && (
              <label className="ml-1 flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={showCity} onChange={(e) => setShowCity(e.target.checked)} />
                Show {city}
              </label>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={!ready} onClick={() => download()} className={buttonClass("primary")}>
              Download picture
            </button>
            <button type="button" disabled={!ready} onClick={() => download(true)} className={buttonClass("secondary")}>
              Download without our info
            </button>
            <button type="button" disabled={!ready} onClick={share} className={`${buttonClass("secondary")} lg:hidden`}>
              Share
            </button>
          </div>
        </Card>

        <Card title="Caption">
          <textarea
            value={caption}
            onChange={(e) => setEdited(e.target.value)}
            rows={7}
            aria-label="Caption"
            className="w-full rounded-xl border border-[#d9d4c6] px-3 py-2.5 text-sm leading-6 outline-none focus:border-[#d4af37]"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => copy(caption, "Caption copied.")} className={buttonClass("primary")}>
              Copy caption
            </button>
            <button
              type="button"
              onClick={() => {
                setVariant((v) => (v + 1) % CAPTION_COUNT);
                setEdited(null);
              }}
              className={buttonClass("secondary")}
            >
              Try another
            </button>
            {(LINK_IN_BIO.has(place) || place === "google") && (
              <button type="button" onClick={() => copy(postLink(place), "Link copied.")} className={buttonClass("secondary")}>
                {place === "google" ? "Copy link for the button" : "Copy link for your bio"}
              </button>
            )}
          </div>
          <p role="status" className={`mt-3 min-h-5 text-sm font-semibold ${message?.bad ? "text-red-700" : "text-[#174734]"}`}>
            {message?.text}
          </p>
        </Card>
      </div>
    </div>
  );
}
