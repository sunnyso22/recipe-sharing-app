"use server";

import { redirect } from "next/navigation";

import { updateRecipe } from "@/db/queries/recipes";
import { requireSignedInUser } from "@/lib/auth/session";
import { parseRecipeId } from "@/lib/recipes";
import {
  recipeFormError,
  recipeFormSchema,
  type RecipeFormState,
  type RecipeFormSubmission,
} from "@/lib/recipes/form";
import { revalidateRecipe } from "@/lib/recipes/revalidate";
import { queueToast } from "@/lib/toast";

const updateRecipeAction = async (
  recipeId: number,
  _state: RecipeFormState,
  input: RecipeFormSubmission,
): Promise<RecipeFormState> => {
  const user = await requireSignedInUser(`/recipes/${recipeId}/edit`);

  if (parseRecipeId(String(recipeId)) === null) {
    return { message: "This recipe could not be updated." };
  }

  const parsed = recipeFormSchema.safeParse(input);

  if (!parsed.success) {
    return recipeFormError(parsed.error);
  }

  let updatedId: number | null;

  try {
    updatedId = await updateRecipe(recipeId, user.id, parsed.data);
  } catch {
    return { message: "This recipe could not be updated." };
  }

  if (updatedId === null) {
    return { message: "This recipe could not be updated." };
  }

  revalidateRecipe(updatedId);
  await queueToast("Recipe updated.");
  redirect(`/recipes/${updatedId}`);
};

export { updateRecipeAction };
