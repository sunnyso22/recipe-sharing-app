"use client";

import { useActionState } from "react";
import { toast } from "sonner";

import { updatePasswordAction } from "@/app/settings/actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { passwordHint } from "@/lib/auth/form";
import {
  initialSettingsFormState,
  type SettingsFormState,
} from "@/lib/settings/form";

const reportPassword = async (
  state: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> => {
  const next = await updatePasswordAction(state, formData);

  if (next.message) {
    toast(next.message);
    return { ...next, message: "" };
  }

  return next;
};

const PasswordForm = () => {
  const [, formAction, pending] = useActionState(
    reportPassword,
    initialSettingsFormState,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">
          <h2>Password</h2>
        </CardTitle>
        <CardDescription>
          Choose a new password for this account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-5" noValidate>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="current-password">
                Current password
              </FieldLabel>
              <Input
                id="current-password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="new-password">New password</FieldLabel>
              <Input
                id="new-password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
              />
              <FieldDescription>{passwordHint}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="confirm-new-password">
                Confirm new password
              </FieldLabel>
              <Input
                id="confirm-new-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
              />
            </Field>
          </FieldGroup>
          <Button type="submit" className="w-fit" disabled={pending}>
            {pending ? "Updating..." : "Update password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export { PasswordForm };
