"use client";

import { useActionState } from "react";
import { toast } from "sonner";

import { updateNameAction } from "@/app/settings/actions";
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
import {
  initialSettingsFormState,
  type SettingsFormState,
} from "@/lib/settings/form";

const reportDisplayName = async (
  state: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> => {
  const next = await updateNameAction(state, formData);

  if (next.message) {
    toast(next.message);
    return { ...next, message: "" };
  }

  return next;
};

const ProfileForm = ({ name, email }: { name: string; email: string }) => {
  const [state, formAction, pending] = useActionState(
    reportDisplayName,
    initialSettingsFormState,
  );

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
            <Field>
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
              />
            </Field>
          </FieldGroup>
          <Button type="submit" className="w-fit" disabled={pending}>
            {pending ? "Saving..." : "Save display name"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export { ProfileForm };
