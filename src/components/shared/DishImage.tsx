/** Responsive dish photography component with graceful fallback and lazy loading. */
import { useEffect, useRef, useState } from "react";
import { KraveMark } from "@/components/brand/KraveMark";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface DishImageProps {
  readonly src: string;
  readonly alt: string;
  readonly className?: string;
  readonly imgClassName?: string;
  readonly loading?: "eager" | "lazy";
  readonly fetchPriority?: "high" | "low" | "auto";
  readonly grayscale?: boolean;
  readonly outlined?: boolean;
}

export function DishImage({
  src,
  alt,
  className,
  imgClassName,
  loading = "lazy",
  fetchPriority,
  grayscale = false,
  outlined = true,
}: DishImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const isLoaded = Boolean(src.trim()) && loadedSrc === src;
  const hasFailed = !src.trim() || failedSrc === src;

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-surface-tint",
        outlined &&
          "outline-1 -outline-offset-1 outline-black/[0.04] dark:outline-white/[0.06]",
        className,
      )}
    >
      {!isLoaded && !hasFailed ? (
        <Skeleton
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full rounded-none"
        />
      ) : null}

      {hasFailed ? (
        <div
          aria-hidden="true"
          className="flex size-full items-center justify-center bg-surface-tint text-muted-foreground/40"
        >
          <KraveMark variant="mono" className="size-8 opacity-40" />
        </div>
      ) : (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          loading={loading}
          decoding="async"
          fetchPriority={fetchPriority}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          className={cn(
            "size-full object-cover",
            isLoaded ? "opacity-100" : "opacity-0",
            grayscale && "grayscale",
            imgClassName,
          )}
        />
      )}
    </div>
  );
}
