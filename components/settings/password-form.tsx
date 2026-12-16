"use client";

import { useActionState } from "react";

import { updatePasswordAction } from "@/app/settings/actions";
import { FormMessage } from "@/components/form-message";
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
import { Spinner } from "@/components/ui/spinner";
import { passwordHint } from "@/lib/auth/form";
import {
  initialSettingsFormState,
  type SettingsField,
  type SettingsFormState,
} from "@/lib/settings/form";
import { toastActionMessage } from "@/lib/toast-action";

const PasswordForm = () => {
  const [state, formAction, pending] = useActionState(
    (formState: SettingsFormState, formData: FormData) =>
      toastActionMessage(updatePasswordAction(formState, formData), {
        skip: (next) => next.status !== "success",
      }),
    initialSettingsFormState,
  );
  const invalid = (field: SettingsField) => {
    return (state.status === "error" && state.field === field) || undefined;
  };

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
            <Field data-invalid={invalid("currentPassword")}>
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
                aria-invalid={invalid("currentPassword")}
              />
            </Field>
            <Field data-invalid={invalid("password")}>
              <FieldLabel htmlFor="new-password">New password</FieldLabel>
              <Input
                id="new-password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                aria-invalid={invalid("password")}
              />
              <FieldDescription>{passwordHint}</FieldDescription>
            </Field>
            <Field data-invalid={invalid("confirmPassword")}>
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
                aria-invalid={invalid("confirmPassword")}
              />
            </Field>
          </FieldGroup>
          <FormMessage
            message={state.status === "error" ? state.message : ""}
            status="error"
          />
          <Button type="submit" className="relative w-fit" disabled={pending}>
            <span className={pending ? "invisible" : undefined}>Update</span>
            {pending ? (
              <Spinner className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
            ) : null}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export { PasswordForm };
