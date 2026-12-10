import * as z from "zod";

import {
  displayNameSchema,
  passwordMismatch,
  passwordSchema,
  passwordsMatch,
} from "@/lib/auth/form";
import { firstIssueMessage } from "@/lib/forms";

const profileFormSchema = z.object({
  name: displayNameSchema,
});

const passwordFormSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Enter your current password.")
      .max(128, "Use 128 characters or fewer."),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine(passwordsMatch, passwordMismatch);

const deleteAccountSchema = z.object({
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(128, "Use 128 characters or fewer."),
});

type SettingsFormValues = {
  name?: string;
  currentPassword?: string;
  password?: string;
  confirmPassword?: string;
};

type SettingsField = keyof SettingsFormValues;

type SettingsFormState = {
  status: "idle" | "error" | "success";
  message: string;
  field?: SettingsField;
  values: SettingsFormValues;
};

const initialSettingsFormState: SettingsFormState = {
  status: "idle",
  message: "",
  values: {},
};

const isSettingsField = (field: unknown): field is SettingsField => {
  return (
    field === "name" ||
    field === "currentPassword" ||
    field === "password" ||
    field === "confirmPassword"
  );
};

const settingsFieldFrom = (error: z.ZodError): SettingsField | undefined => {
  const field = error.issues[0]?.path[0];

  return isSettingsField(field) ? field : undefined;
};

const settingsState = (
  status: SettingsFormState["status"],
  message: string,
  values: SettingsFormValues = {},
  field?: SettingsField,
): SettingsFormState => {
  return field
    ? { status, message, field, values }
    : { status, message, values };
};

const settingsError = (
  error: z.ZodError,
  values: SettingsFormValues = {},
): SettingsFormState => {
  return settingsState(
    "error",
    firstIssueMessage(error),
    { name: values.name },
    settingsFieldFrom(error),
  );
};

export {
  deleteAccountSchema,
  initialSettingsFormState,
  passwordFormSchema,
  profileFormSchema,
  settingsError,
  settingsState,
};
export type { SettingsField, SettingsFormState };
