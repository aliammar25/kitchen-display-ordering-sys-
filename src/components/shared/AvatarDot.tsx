/** Circular guest/staff avatar supporting uploaded photo, initials, or preset smiley icons. */
import { useState } from "react";
import { getNameInitials } from "@/domain/display-name";
import { cn } from "@/lib/utils";

export interface AvatarDotPreset {
  readonly id: number;
  readonly label: string;
  readonly bg: string;
  readonly ring: string;
  readonly eyeColor: string;
}

export const AVATAR_DOT_PRESETS: ReadonlyArray<AvatarDotPreset> = [
  { id: 0, label: "Ember", bg: "#EB4A1E", ring: "#FDBA9F", eyeColor: "#FFFFFF" },
  { id: 1, label: "Violet", bg: "#7C5CFF", ring: "#C4B5FD", eyeColor: "#FFFFFF" },
  { id: 2, label: "Sky", bg: "#0284C7", ring: "#7DD3FC", eyeColor: "#FFFFFF" },
  { id: 3, label: "Emerald", bg: "#16A34A", ring: "#86EFAC", eyeColor: "#FFFFFF" },
  { id: 4, label: "Amber", bg: "#F59E0B", ring: "#FDE68A", eyeColor: "#18181B" },
  { id: 5, label: "Rose", bg: "#E11D48", ring: "#FDA4AF", eyeColor: "#FFFFFF" },
  { id: 6, label: "Teal", bg: "#0D9488", ring: "#99F6E4", eyeColor: "#FFFFFF" },
  { id: 7, label: "Charcoal", bg: "#334155", ring: "#CBD5E1", eyeColor: "#FFFFFF" },
];

export function getAvatarPreset(avatarId: number): AvatarDotPreset {
  const safeIndex = Math.abs(Math.floor(avatarId)) % AVATAR_DOT_PRESETS.length;
  return AVATAR_DOT_PRESETS[safeIndex] ?? AVATAR_DOT_PRESETS[0]!;
}

interface AvatarDotProps {
  readonly avatarId: number;
  readonly name?: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly imageUrl?: string;
  readonly size?: "xs" | "sm" | "md" | "lg" | "xl";
  readonly mode?: "face" | "initial" | "initials";
  readonly ringless?: boolean;
  readonly className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarDotProps["size"]>, string> = {
  xs: "size-6 text-xs",
  sm: "size-8 text-xs",
  md: "size-10 text-xs",
  lg: "size-12 text-sm",
  xl: "size-16 text-lg",
};

export function AvatarDot({
  avatarId,
  name = "",
  firstName,
  lastName,
  imageUrl,
  size = "sm",
  mode = "face",
  ringless = false,
  className,
}: AvatarDotProps) {
  const preset = getAvatarPreset(avatarId);
  const initials = getNameInitials(name, firstName, lastName);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmedUrl = imageUrl?.trim() ?? "";
  const showPhoto = Boolean(trimmedUrl) && failedUrl !== trimmedUrl;
  const showInitials = !showPhoto && (mode === "initials" || mode === "initial");

  return (
    <span
      aria-hidden="true"
      style={{
        backgroundColor: preset.bg,
        boxShadow: ringless ? undefined : `0 0 0 2px ${preset.ring}44`,
      }}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold select-none",
        !ringless && "shadow-xs",
        SIZE_CLASSES[size],
        className,
      )}
    >
      {showPhoto ? (
        <img
          src={trimmedUrl}
          alt=""
          onError={() => setFailedUrl(trimmedUrl)}
          className="size-full object-cover"
        />
      ) : showInitials ? (
        <span
          style={{ color: preset.eyeColor }}
          className="leading-none tracking-tight"
        >
          {initials}
        </span>
      ) : (
        <svg viewBox="0 0 32 32" className="size-[72%]" fill="none">
          <rect
            x="11"
            y="10.5"
            width="2.6"
            height="6.2"
            rx="1.3"
            transform="rotate(-8 12.3 13.6)"
            fill={preset.eyeColor}
          />
          <rect
            x="18.2"
            y="10.5"
            width="2.6"
            height="6.2"
            rx="1.3"
            transform="rotate(-8 19.5 13.6)"
            fill={preset.eyeColor}
          />
          <path
            d="M12.6 20.5C14.1 22.1 17.5 22.1 19 20.4"
            stroke={preset.eyeColor}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  );
}
