"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { listRecipeImagePaths } from "@/db/queries/recipes";
import { auth } from "@/lib/auth/auth";
import { requireSignedInUser } from "@/lib/auth/session";
import { readFormString } from "@/lib/forms";
import { removeRecipeImage } from "@/lib/recipes/image-store";
import {
  passwordFormSchema,
  profileFormSchema,
  settingsError,
  type SettingsFormState,
  settingsState,
} from "@/lib/settings/form";
import { queueToast } from "@/lib/toast";

const requestHeaders = async () => {
  return new Headers(await headers());
};

const updateNameAction = async (
  _state: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> => {
  await requireSignedInUser("/settings");

  const values = { name: readFormString(formData, "name") };
  const parsed = profileFormSchema.safeParse(values);

  if (!parsed.success) {
    return settingsError(parsed.error, values);
  }

  try {
    await auth.api.updateUser({
      body: { name: parsed.data.name },
      headers: await requestHeaders(),
    });
  } catch {
    return settingsState("error", "Something went wrong. Try again.", values);
  }

  revalidatePath("/", "layout");

  return settingsState("success", "Display name updated.", {
    name: parsed.data.name,
  });
};

const updatePasswordAction = async (
  _state: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> => {
  await requireSignedInUser("/settings");

  const values = {
    currentPassword: readFormString(formData, "currentPassword"),
    password: readFormString(formData, "password"),
    confirmPassword: readFormString(formData, "confirmPassword"),
  };
  const parsed = passwordFormSchema.safeParse(values);

  if (!parsed.success) {
    return settingsError(parsed.error);
  }

  try {
    await auth.api.changePassword({
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.password,
        revokeOtherSessions: true,
      },
      headers: await requestHeaders(),
    });
  } catch {
    return settingsState(
      "error",
      "Current password is incorrect.",
      {},
      "currentPassword",
    );
  }

  return settingsState("success", "Password updated.");
};

const deleteAccountAction = async (
  _state: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> => {
  const user = await requireSignedInUser("/settings");
  const password = readFormString(formData, "password");

  if (password.length === 0) {
    return settingsState("error", "Enter your password.");
  }

  const imagePaths = await listRecipeImagePaths(user.id);

  try {
    await auth.api.deleteUser({
      body: { password },
      headers: await requestHeaders(),
    });
  } catch {
    return settingsState("error", "Password is incorrect.");
  }

  for (const path of imagePaths) {
    try {
      await removeRecipeImage(path);
    } catch {
      // The account is already gone. Keep going so every file is attempted.
    }
  }

  await queueToast("Account deleted.");
  redirect("/");
};

export { deleteAccountAction, updateNameAction, updatePasswordAction };
