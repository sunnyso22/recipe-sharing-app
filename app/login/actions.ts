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
import { safeReturnPath, signOutDestination } from "@/lib/auth/policy";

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

const pathSegment = (pathname: string, pattern: RegExp) => {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path.match(pattern)?.[1] ?? null;
};

const decodedSegment = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

const destinationAfterSignOut = async (from: FormDataEntryValue | null) => {
  const destination = signOutDestination(from);

  if (destination === "/") {
    return "/";
  }

  const pathname = new URL(destination, "http://localhost").pathname;
  const recipeId = pathSegment(pathname, /^\/recipes\/([^/]+)$/);

  if (recipeId && recipeId !== "new") {
    const recipe = await getRecipeByParam(recipeId);
    return recipe ? destination : "/";
  }

  const userId = pathSegment(pathname, /^\/cookbook\/([^/]+)$/);

  if (userId) {
    const decoded = decodedSegment(userId);

    if (!decoded) {
      return "/";
    }

    const owner = await getCookbookOwner(decoded);
    return owner ? destination : "/";
  }

  return destination;
};

const signOutAction = async (formData: FormData) => {
  await auth.api.signOut({
    headers: await requestHeaders(),
  });
  redirect(await destinationAfterSignOut(formData.get("from")));
};

export { signInAction, signOutAction, signUpAction };
