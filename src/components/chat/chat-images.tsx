"use client";

import { useCallback, useState } from "react";
import { cn } from "#/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog";

interface ChatImage {
  url: string;
  filename?: string;
  mediaType?: string;
}

interface ChatImageGalleryProps {
  images: ChatImage[];
}

/**
 * Compact thumbnail row for images in chat messages. Clicking a thumbnail
 * opens a dialog (lightbox) with prev/next navigation for multiple images.
 */
export function ChatImageGallery({ images }: ChatImageGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const openLightbox = useCallback((i: number) => setLightboxIndex(i), []);
  const closeLightbox = useCallback(() => setLightboxIndex(null), []);

  const prev = useCallback(() => {
    setLightboxIndex((i) => (i === null ? i : (i - 1 + images.length) % images.length));
  }, [images.length]);
  const next = useCallback(() => {
    setLightboxIndex((i) => (i === null ? i : (i + 1) % images.length));
  }, [images.length]);

  const count = images.length;
  const thumbCount = Math.min(count, 4);
  const extra = count - thumbCount;

  const active = lightboxIndex !== null ? images[lightboxIndex] : null;

  return (
    <>
      <div
        className={cn(
          "flex items-start gap-1.5",
          count === 1 ? "max-w-[160px]" : "max-w-[260px]",
        )}
      >
        {images.slice(0, thumbCount).map((img, i) => (
          <button
            key={img.url}
            type="button"
            onClick={() => openLightbox(i)}
            className={cn(
              "group relative flex shrink-0 cursor-pointer overflow-hidden rounded-lg border border-border/60 bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              count === 1 ? "size-16" : "size-14",
            )}
            aria-label={`View ${img.filename ?? "image"}`}
          >
            <img
              src={img.url}
              alt={img.filename ?? "Image"}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
            />
            <span className="absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/20" />
            {i === thumbCount - 1 && extra > 0 && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-xs font-semibold text-white">
                +{extra}
              </span>
            )}
          </button>
        ))}
      </div>

      {count === 1 && images[0].filename && (
        <p className="mt-1 text-[10px] text-muted-foreground/70 truncate">{images[0].filename}</p>
      )}

      <Dialog
        open={lightboxIndex !== null}
        onOpenChange={(open) => {
          if (!open) closeLightbox();
        }}
      >
        {active && (
          <DialogContent
            showCloseButton
            className="max-w-4xl border-0 bg-transparent p-0 shadow-none sm:max-w-5xl"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") prev();
              if (e.key === "ArrowRight") next();
            }}
          >
            <DialogTitle className="sr-only">
              {active.filename ?? "Image preview"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {count > 1
                ? `Image ${lightboxIndex! + 1} of ${count}`
                : active.filename ?? "Image preview"}
            </DialogDescription>

            <div className="flex max-h-[85vh] w-full flex-col items-center justify-center gap-3">
              <img
                src={active.url}
                alt={active.filename ?? "Image"}
                className="max-h-[82vh] w-auto max-w-full rounded-lg object-contain shadow-2xl"
              />
              {count > 1 && (
                <span className="text-xs text-muted-foreground">
                  {active.filename ?? "Image"} · {lightboxIndex! + 1} / {count}
                </span>
              )}
            </div>

            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={prev}
                  aria-label="Previous image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 flex size-10 items-center justify-center rounded-full bg-black/40 text-white transition-colors hover:bg-black/60 cursor-pointer"
                >
                  <ChevronLeft className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={next}
                  aria-label="Next image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 flex size-10 items-center justify-center rounded-full bg-black/40 text-white transition-colors hover:bg-black/60 cursor-pointer"
                >
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}