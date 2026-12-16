"use client";

import { useActionState } from "react";

import { updateNameAction } from "@/app/settings/actions";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  initialSettingsFormState,
  type SettingsFormState,
} from "@/lib/settings/form";
import { toastActionMessage } from "@/lib/toast-action";

const ProfileForm = ({ name, email }: { name: string; email: string }) => {
  const [state, formAction, pending] = useActionState(
    (formState: SettingsFormState, formData: FormData) =>
      toastActionMessage(updateNameAction(formState, formData), {
        skip: (next) =>
          next.status === "error" &&
          next.message !== "Something went wrong. Try again.",
      }),
    initialSettingsFormState,
  );
  const invalidName =
    (state.status === "error" && state.field === "name") || undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">
          <h2>Profile</h2>
        </CardTitle>
        <CardDescription>
          This is the name shown next to your recipes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-5" noValidate>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="profile-email">Email</FieldLabel>
              <Input id="profile-email" defaultValue={email} readOnly disabled />
            </Field>
            <Field data-invalid={invalidName}>
              <FieldLabel htmlFor="profile-display-name">
                Display name
              </FieldLabel>
              <Input
                id="profile-display-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Ada Lovelace"
                defaultValue={state.values.name ?? name}
                required
                maxLength={80}
                aria-invalid={invalidName}
              />
            </Field>
          </FieldGroup>
          <FormMessage
            message={state.status === "error" ? state.message : ""}
            status="error"
          />
          <Button type="submit" className="relative w-fit" disabled={pending}>
            <span className={pending ? "invisible" : undefined}>Save</span>
            {pending ? (
              <Spinner className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
            ) : null}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export { ProfileForm };
