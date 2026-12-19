"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getCookbookOwner } from "@/db/queries/accounts";
import { getRecipeByParam } from "@/db/queries/recipes";
import { auth } from "@/lib/auth/auth";
import {
  authFormError,
  type AuthFormState,
  authFormValuesForClient,
  initialAuthFormState,
  invalidAuthFields,
  readAuthFormValues,
  signInFormSchema,
  signUpFormSchema,
} from "@/lib/auth/form";
import {
  destinationAfterSignOut,
  safeReturnPath,
  signOutPlan,
} from "@/lib/auth/policy";

const checkYourEmail =
  "Check your email for a link to confirm it and sign in.";

const signInFailureMessage = "Email or password is incorrect.";

const requestHeaders = async () => {
  return new Headers(await headers());
};

const signInAction = async (
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> => {
  const values = readAuthFormValues(formData);
  const parsed = signInFormSchema.safeParse({
    email: values.email,
    password: values.password,
  });

  if (!parsed.success) {
    return invalidAuthFields(parsed.error, values);
  }

  try {
    await auth.api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
      },
      headers: await requestHeaders(),
    });
  } catch {
    return authFormError(signInFailureMessage, {}, values);
  }

  redirect(safeReturnPath(formData.get("next")));
};

const signUpAction = async (
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> => {
  const values = readAuthFormValues(formData);
  const parsed = signUpFormSchema.safeParse({
    name: values.name,
    email: values.email,
    password: values.password,
    confirmPassword: values.confirmPassword,
  });

  if (!parsed.success) {
    return invalidAuthFields(parsed.error, values);
  }

  try {
    await auth.api.signUpEmail({
      body: {
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        callbackURL: "/",
      },
      headers: await requestHeaders(),
    });
  } catch {
    return authFormError("Something went wrong. Try again.", {}, values);
  }

  return {
    ...initialAuthFormState,
    status: "success",
    message: checkYourEmail,
    values: authFormValuesForClient(values),
  };
};

const destinationAfterSignOutLookup = async (
  from: FormDataEntryValue | null,
) => {
  const plan = signOutPlan(from);

  if (plan.recipeId) {
    const recipe = await getRecipeByParam(plan.recipeId);
    return destinationAfterSignOut(plan, recipe !== null);
  }

  if (plan.cookbookUserId) {
    const owner = await getCookbookOwner(plan.cookbookUserId);
    return destinationAfterSignOut(plan, owner !== null);
  }

  return destinationAfterSignOut(plan, true);
};

const signOutAction = async (formData: FormData) => {
  await auth.api.signOut({
    headers: await requestHeaders(),
  });
  redirect(await destinationAfterSignOutLookup(formData.get("from")));
};

export { signInAction, signOutAction, signUpAction };
