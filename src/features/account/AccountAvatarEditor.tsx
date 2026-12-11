/** Profile avatar editor: the live avatar, the three identity modes and the colour presets, as ONE block that sits ABOVE the editable name fields. */
import { useRef } from "react";
import type { AvatarStyle } from "@/app/store/store-context";
import { AVATAR_DOT_PRESETS, AvatarDot } from "@/components/shared/AvatarDot";
import { cn } from "@/lib/utils";

function resizeProfileImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read_failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode_failed"));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("canvas_failed"));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const webp = canvas.toDataURL("image/webp", 0.82);
        if (webp.startsWith("data:image/webp") && webp.length < 44_000) {
          resolve(webp);
          return;
        }
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result ?? "");
    };
    reader.readAsDataURL(file);
  });
}

interface AccountAvatarEditorProps {
  readonly avatarId: number;
  readonly avatarStyle: AvatarStyle;
  readonly avatarImageUrl: string;
  readonly displayName: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly previewInitials: string;
  readonly isAr: boolean;
  readonly onPickAvatarId: (avatarId: number) => void;
  readonly onPhotoSelected: (dataUrl: string) => void;
  readonly onStyleSelected: (style: AvatarStyle) => void;
  readonly onError: (message: string) => void;
}

export function AccountAvatarEditor({
  avatarId,
  avatarStyle,
  avatarImageUrl,
  displayName,
  firstName,
  lastName,
  previewInitials,
  isAr,
  onPickAvatarId,
  onPhotoSelected,
  onStyleSelected,
  onError,
}: AccountAvatarEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      onError(
        isAr
          ? "اختار ملف صورة صحيح (JPG أو PNG)."
          : "Please select a valid image file.",
      );
      return;
    }
    try {
      const dataUrl = await resizeProfileImageFile(file);
      onPhotoSelected(dataUrl);
    } catch {
      onError(
        isAr
          ? "تعذر قراءة الصورة. جرب صورة تانية."
          : "Could not process that photo. Try another image.",
      );
    }
  };

  const activeMode = avatarImageUrl ? "photo" : avatarStyle;

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <AvatarDot
        avatarId={avatarId}
        name={displayName}
        firstName={firstName}
        lastName={lastName}
        mode={avatarStyle}
        imageUrl={avatarImageUrl || undefined}
        size="xl"
      />

      <div className="flex flex-1 flex-col gap-3.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          tabIndex={-1}
          onChange={(event) => {
            void handleFileSelected(event);
          }}
          className="sr-only"
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-full bg-surface-tint p-1">
            <button
              type="button"
              aria-pressed={activeMode === "photo"}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold transition-colors",
                activeMode === "photo"
                  ? "bg-raised text-foreground shadow-2xs dark:ring-1 dark:ring-white/12"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {avatarImageUrl
                ? isAr
                  ? "تغيير الصورة"
                  : "Photo"
                : isAr
                  ? "رفع صورة"
                  : "Upload"}
            </button>
            <button
              type="button"
              aria-pressed={activeMode === "initials"}
              onClick={() => onStyleSelected("initials")}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold transition-colors",
                activeMode === "initials"
                  ? "bg-raised text-foreground shadow-2xs dark:ring-1 dark:ring-white/12"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {isAr
                ? `الحروف (${previewInitials})`
                : `Initials (${previewInitials})`}
            </button>
            <button
              type="button"
              aria-pressed={activeMode === "face"}
              onClick={() => onStyleSelected("face")}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold transition-colors",
                activeMode === "face"
                  ? "bg-raised text-foreground shadow-2xs dark:ring-1 dark:ring-white/12"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {isAr ? "أيقونة كريف" : "Smiley"}
            </button>
          </div>

          {avatarImageUrl ? (
            <button
              type="button"
              onClick={() => onPhotoSelected("")}
              className="rounded-full px-2.5 py-1 text-xs font-normal text-muted-foreground transition-colors hover:text-destructive"
            >
              {isAr ? "إزالة الصورة" : "Remove photo"}
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {AVATAR_DOT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onPickAvatarId(preset.id)}
              aria-label={
                isAr
                  ? `اختيار اللون ${preset.id + 1}`
                  : `Select avatar color ${preset.id + 1}`
              }
              aria-pressed={avatarId === preset.id}
              className={cn(
                "rounded-full p-0.5 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.95]",
                avatarId === preset.id
                  ? "ring-2 ring-foreground"
                  : "opacity-70 hover:opacity-100",
              )}
            >
              <AvatarDot
                avatarId={preset.id}
                name={displayName}
                firstName={firstName}
                lastName={lastName}
                mode={avatarStyle}
                size="xs"
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
