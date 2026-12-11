/** Profile editor with client-side 160px canvas avatar resizing, phone, and allergy notes. */
import { useState } from "react";
import type {
  AccountPreferencesPatch,
  AvatarStyle,
  MemberGender,
  ProfileUpdateResult,
  UserAccount,
} from "@/app/store/store-context";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import {
  formatTableDisplayName,
  getNameInitials,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_LEGAL_NAME_LENGTH,
  sanitizeDisplayName,
} from "@/domain/display-name";
import {
  sanitizePersonNameInput,
  sanitizePhoneInput,
} from "@/domain/input-validation";
import { isValidEgyptianMobile } from "@/domain/phone";
import { AccountAvatarEditor } from "@/features/account/AccountAvatarEditor";
import { AccountDangerZoneRow } from "@/features/account/AccountDangerZoneRow";
import { DeleteAccountDialog } from "@/features/account/DeleteAccountDialog";

const MAX_BIRTHDAY_ISO = `${new Date().getFullYear() - 10}-12-31`;

interface AccountSettingsTabProps {
  readonly account: UserAccount;
  readonly isAr: boolean;
  readonly onUpdatePreferences: (
    input: AccountPreferencesPatch,
  ) => Promise<ProfileUpdateResult>;
  readonly onDeleteAccount: () => Promise<boolean>;
}

export function AccountSettingsTab({
  account,
  isAr,
  onUpdatePreferences,
  onDeleteAccount,
}: AccountSettingsTabProps) {
  const [editFirstNameDraft, setEditFirstNameDraft] = useState<string | null>(null);
  const [editLastNameDraft, setEditLastNameDraft] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState<string | null>(null);
  const [editPhoneDraft, setEditPhoneDraft] = useState<string | null>(null);
  const [editGenderDraft, setEditGenderDraft] = useState<MemberGender | "" | null>(null);
  const [editBirthdayDraft, setEditBirthdayDraft] = useState<string | null>(null);
  const [editAvatarDraft, setEditAvatarDraft] = useState<number | null>(null);
  const [editAvatarStyleDraft, setEditAvatarStyleDraft] = useState<AvatarStyle | null>(null);
  const [editAvatarImageDraft, setEditAvatarImageDraft] = useState<string | null>(null);
  const [editDietaryDraft, setEditDietaryDraft] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const editFirstName = editFirstNameDraft ?? account.firstName ?? "";
  const editLastName = editLastNameDraft ?? account.lastName ?? "";
  const editName = editNameDraft ?? account.name;
  const editPhone = editPhoneDraft ?? account.phone ?? "";
  const editGender: MemberGender | "" = editGenderDraft ?? account.gender ?? "";
  const editBirthday = editBirthdayDraft ?? account.birthday ?? "";
  const editAvatar = editAvatarDraft ?? account.avatarId;
  const editAvatarStyle: AvatarStyle =
    editAvatarStyleDraft ?? account.avatarStyle ?? "face";
  const editAvatarImage =
    editAvatarImageDraft !== null
      ? editAvatarImageDraft
      : (account.avatarImageUrl ?? "");
  const editDietary = editDietaryDraft ?? account.dietaryNote;

  const resetEditDrafts = () => {
    setEditFirstNameDraft(null);
    setEditLastNameDraft(null);
    setEditNameDraft(null);
    setEditPhoneDraft(null);
    setEditGenderDraft(null);
    setEditBirthdayDraft(null);
    setEditAvatarDraft(null);
    setEditAvatarStyleDraft(null);
    setEditAvatarImageDraft(null);
    setEditDietaryDraft(null);
    setProfileError(null);
  };

  const handleSaveSettings = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setProfileError(null);

    const fallbackFromLegal = [editFirstName.trim(), editLastName.trim()]
      .filter(Boolean)
      .join(" ");
    const cleanedDisplay = sanitizeDisplayName(
      editName.trim() || fallbackFromLegal,
    );
    if (cleanedDisplay.length < 2) {
      setProfileError(
        isAr
          ? "اكتب اسم العرض (حرفين على الأقل)."
          : "Enter a display name (at least 2 characters).",
      );
      return;
    }

    const cleanedPhone = editPhone.trim();
    if (cleanedPhone && !isValidEgyptianMobile(cleanedPhone)) {
      setProfileError(
        isAr
          ? "اكتب رقم موبايل مصري حقيقي (مثال: 010 2345 6789). الأرقام المكررة أو الوهمية غير مقبولة."
          : "Enter a real Egyptian mobile number (e.g. 010 2345 6789). Repeated or placeholder digits are not accepted.",
      );
      return;
    }

    setSavingProfile(true);
    try {
      const result = await onUpdatePreferences({
        name: cleanedDisplay,
        firstName: editFirstName.trim().slice(0, MAX_LEGAL_NAME_LENGTH),
        lastName: editLastName.trim().slice(0, MAX_LEGAL_NAME_LENGTH),
        phone: cleanedPhone,
        gender: editGender,
        birthday: editBirthday.trim(),
        avatarId: editAvatar,
        avatarStyle: editAvatarStyle,
        avatarImageUrl: editAvatarImage,
        dietaryNote: editDietary,
      });
      if (!result.ok) {
        setProfileError(isAr ? result.errorAr : result.errorEn);
        return;
      }
      resetEditDrafts();
      toast.add({
        type: "success",
        title: isAr ? "تم حفظ بيانات حسابك" : "Profile saved",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const legalFullName = [account.firstName, account.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const previewTableName = formatTableDisplayName(
    editName.trim() || legalFullName || account.name,
    14,
  );
  const previewInitials = getNameInitials(
    editName.trim() || account.name,
    editFirstName,
    editLastName,
  );
  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
        {isAr ? "الملف والإعدادات" : "Profile & Settings"}
      </h2>

      <form
        onSubmit={(event) => {
          void handleSaveSettings(event);
        }}
        className="flex flex-col gap-8 rounded-[28px] bg-card p-6 shadow-card sm:p-8"
      >
        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-bold text-foreground">
            {isAr ? "الاسم والهوية" : "Name & Identity"}
          </h3>

          <AccountAvatarEditor
            avatarId={editAvatar}
            avatarStyle={editAvatarStyle}
            avatarImageUrl={editAvatarImage}
            displayName={editName || account.name}
            firstName={editFirstName}
            lastName={editLastName}
            previewInitials={previewInitials}
            isAr={isAr}
            onPickAvatarId={(avatarId) => {
              setEditAvatarDraft(avatarId);
              setProfileError(null);
            }}
            onPhotoSelected={(dataUrl) => {
              setEditAvatarImageDraft(dataUrl);
              setProfileError(null);
            }}
            onStyleSelected={(style) => {
              setEditAvatarImageDraft(String());
              setEditAvatarStyleDraft(style);
              setProfileError(null);
            }}
            onError={setProfileError}
          />

          <FieldGroup className="gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="set-first-name">
                  {isAr ? "الاسم الأول" : "First Name"}
                </FieldLabel>
                <Input
                  id="set-first-name"
                  autoComplete="given-name"
                  maxLength={MAX_LEGAL_NAME_LENGTH}
                  value={editFirstName}
                  onChange={(event) => {
                    setEditFirstNameDraft(
                      sanitizePersonNameInput(
                        event.target.value,
                        MAX_LEGAL_NAME_LENGTH,
                      ),
                    );
                    setProfileError(null);
                  }}
                  placeholder={isAr ? "أحمد" : "Ahmed"}
                  className="h-10 rounded-2xl border-border/80 bg-background"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="set-last-name">
                  {isAr ? "الاسم الأخير" : "Last Name"}
                </FieldLabel>
                <Input
                  id="set-last-name"
                  autoComplete="family-name"
                  maxLength={MAX_LEGAL_NAME_LENGTH}
                  value={editLastName}
                  onChange={(event) => {
                    setEditLastNameDraft(
                      sanitizePersonNameInput(
                        event.target.value,
                        MAX_LEGAL_NAME_LENGTH,
                      ),
                    );
                    setProfileError(null);
                  }}
                  placeholder={isAr ? "هشام" : "Hesham"}
                  className="h-10 rounded-2xl border-border/80 bg-background"
                />
              </Field>
            </div>

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="set-name">
                  {isAr ? "اسم العرض على الترابيزة" : "Table Display Name"}
                </FieldLabel>
                <span className="text-xs text-muted-foreground tabular-price">
                  {editName.length}/{MAX_DISPLAY_NAME_LENGTH}
                </span>
              </div>
              <Input
                id="set-name"
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                value={editName}
                onChange={(event) => {
                  setEditNameDraft(
                    sanitizePersonNameInput(
                      event.target.value,
                      MAX_DISPLAY_NAME_LENGTH,
                    ),
                  );
                  setProfileError(null);
                }}
                placeholder={
                  isAr
                    ? "اسم واحد أو اسمين (20 حرف)"
                    : "1 or 2 names (20 chars max)"
                }
                className="h-10 rounded-2xl border-border/80 bg-background"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {isAr ? (
                  <>
                    يظهر لصحابك على الترابيزة باسم{" "}
                    <bdi dir="auto" className="font-bold text-foreground">
                      {previewTableName}
                    </bdi>
                    {" "}
                    (اسم واحد أو اسمين). الشريط العلوي يعرض اسمك الأول فقط.
                  </>
                ) : (
                  <>
                    Shown to your tablemates as{" "}
                    <bdi dir="auto" className="font-bold text-foreground">
                      {previewTableName}
                    </bdi>
                    {" "}
                    (one or two names). The top bar always shows your first name only.
                  </>
                )}
              </p>
            </Field>
          </FieldGroup>
        </div>

        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-bold text-foreground">
            {isAr ? "التواصل وتفضيلات المطبخ" : "Contact & Kitchen Details"}
          </h3>

          <FieldGroup className="gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="set-phone">
                  {isAr ? "رقم الموبايل" : "Mobile Number"}
                </FieldLabel>
                <Input
                  id="set-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={18}
                  value={editPhone}
                  onChange={(event) => {
                    setEditPhoneDraft(sanitizePhoneInput(event.target.value));
                    setProfileError(null);
                  }}
                  placeholder="010 2345 6789"
                  className="h-10 rounded-2xl border-border/80 bg-background"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="set-gender">
                  {isAr ? "النوع" : "Gender"}
                </FieldLabel>
                <Select
                  value={editGender || "unset"}
                  onValueChange={(value) => {
                    if (
                      value === "male" ||
                      value === "female" ||
                      value === "prefer-not-to-say"
                    ) {
                      setEditGenderDraft(value);
                    } else {
                      setEditGenderDraft("");
                    }
                    setProfileError(null);
                  }}
                >
                  <SelectTrigger
                    id="set-gender"
                    aria-label={isAr ? "النوع" : "Gender"}
                    className="h-10 w-full rounded-2xl border-border/80 bg-background"
                  >
                    <SelectValue>
                      {editGender === "male"
                        ? isAr
                          ? "ذكر"
                          : "Male"
                        : editGender === "female"
                          ? isAr
                            ? "أنثى"
                            : "Female"
                          : editGender === "prefer-not-to-say"
                            ? isAr
                              ? "أفضل عدم الذكر"
                              : "Prefer not to say"
                            : isAr
                              ? "غير محدد"
                              : "Not specified"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="unset">
                      {isAr ? "غير محدد" : "Not specified"}
                    </SelectItem>
                    <SelectItem value="male">
                      {isAr ? "ذكر" : "Male"}
                    </SelectItem>
                    <SelectItem value="female">
                      {isAr ? "أنثى" : "Female"}
                    </SelectItem>
                    <SelectItem value="prefer-not-to-say">
                      {isAr ? "أفضل عدم الذكر" : "Prefer not to say"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="set-birthday">
                  {isAr ? "تاريخ الميلاد" : "Birthday"}
                </FieldLabel>
                <Input
                  id="set-birthday"
                  type="date"
                  min="1920-01-01"
                  max={MAX_BIRTHDAY_ISO}
                  value={editBirthday}
                  onChange={(event) => {
                    setEditBirthdayDraft(event.target.value);
                    setProfileError(null);
                  }}
                  className="h-10 rounded-2xl border-border/80 bg-background"
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="set-diet">
                {isAr
                  ? "ملاحظة الحساسية أو المطبخ"
                  : "Saved Allergy / Kitchen Note"}
              </FieldLabel>
              <Input
                id="set-diet"
                maxLength={160}
                value={editDietary}
                onChange={(event) => {
                  setEditDietaryDraft(event.target.value);
                  setProfileError(null);
                }}
                placeholder={
                  isAr
                    ? "مثال: حساسية مكسرات، بدون سمسم"
                    : "e.g. Nut allergy, no sesame"
                }
                className="h-10 rounded-2xl border-border/80 bg-background"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {isAr
                  ? "تضاف تلقائيا لتذاكر ترابيزتك على شاشة المطبخ."
                  : "Automatically attached to your table tickets for the kitchen."}
              </p>
            </Field>
          </FieldGroup>

          {profileError ? (
            <p
              role="alert"
              className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-normal text-destructive"
            >
              {profileError}
            </p>
          ) : null}

          <div className="flex pt-1 sm:justify-end">
            <Button
              type="submit"
              disabled={savingProfile}
              className="w-full min-h-11 rounded-full px-6 font-bold active:scale-[0.97] sm:w-auto"
            >
              {savingProfile
                ? isAr
                  ? "جاري الحفظ..."
                  : "Saving..."
                : isAr
                  ? "حفظ التغييرات"
                  : "Save Changes"}
            </Button>
          </div>
        </div>
      </form>

      <AccountDangerZoneRow
        isStaff={account.role !== "customer"}
        isAr={isAr}
        onRequestDelete={() => setDeleteDialogOpen(true)}
      />

      <DeleteAccountDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        accountEmail={account.email}
        isAr={isAr}
        onDeleteAccount={onDeleteAccount}
        onDeleted={resetEditDrafts}
      />
    </section>
  );
}
