"use server";

import { revalidatePath } from "next/cache";
import { createBeforeAfterPair, deleteBeforeAfterPair } from "@/lib/beforeAfter";
import { userWhoCan } from "@/lib/access";
import { featurePhoto, hidePhotos, unfeaturePhoto, unhidePhoto } from "@/lib/featuredGalleryPhotos";

// The CRM page, plus the public pages that show picked photos (cached
// for up to an hour otherwise).
function refreshPages() {
  revalidatePath("/gallery");
  revalidatePath("/site");
  revalidatePath("/site/our-work");
  revalidatePath("/site/commercial-turf-cleaning");
  revalidatePath("/site/service-areas/[city]", "page");
}

export async function featurePhotoAction(
  jobberClientId: string,
  jobberVisitId: string,
  photoPath: string
): Promise<{ error: string | null }> {
  const actor = await userWhoCan("gallery");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const result = await featurePhoto(
    jobberClientId,
    jobberVisitId,
    photoPath,
    actor.id
  );

  if (result.error) {
    return result;
  }

  refreshPages();

  return { error: null };
}

export async function unfeaturePhotoAction(
  photoPath: string
): Promise<{ error: string | null }> {
  const actor = await userWhoCan("gallery");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const result = await unfeaturePhoto(photoPath);

  if (result.error) {
    return result;
  }

  refreshPages();

  return { error: null };
}

// No page refresh here on purpose: the photo is already gone from the
// screen (GalleryGrid), and reloading thousands of photos after every
// click would make going through them slow.
export async function hidePhotosAction(photoPaths: string[]): Promise<{ error: string | null }> {
  const actor = await userWhoCan("gallery");
  if (!actor) return { error: "You must be signed in." };
  return hidePhotos(photoPaths.slice(0, 100), actor.id);
}

export async function unhidePhotoAction(photoPath: string): Promise<{ error: string | null }> {
  const actor = await userWhoCan("gallery");
  if (!actor) return { error: "You must be signed in." };
  return unhidePhoto(photoPath);
}

export async function createPairAction(
  jobberClientId: string,
  beforePath: string,
  afterPath: string
): Promise<{ error: string | null }> {
  const actor = await userWhoCan("gallery");
  if (!actor) return { error: "You must be signed in." };
  const result = await createBeforeAfterPair(jobberClientId, beforePath, afterPath, actor.id);
  if (!result.error) refreshPages();
  return result;
}

export async function deletePairAction(id: string): Promise<{ error: string | null }> {
  const actor = await userWhoCan("gallery");
  if (!actor) return { error: "You must be signed in." };
  const result = await deleteBeforeAfterPair(id);
  if (!result.error) refreshPages();
  return result;
}
