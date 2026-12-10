"use server";

import { redirect } from "next/navigation";

import { createRecipe } from "@/db/queries/recipes";
import { requireSignedInUser } from "@/lib/auth/session";
import {
  recipeFormError,
  recipeFormSchema,
  type RecipeFormState,
  type RecipeFormValues,
} from "@/lib/recipes/form";
import { revalidateRecipeLists } from "@/lib/recipes/revalidate";
import { queueToast } from "@/lib/toast";

const createRecipeAction = async (
  _state: RecipeFormState,
  input: RecipeFormValues,
): Promise<RecipeFormState> => {
  const user = await requireSignedInUser("/recipes/new");
  const parsed = recipeFormSchema.safeParse(input);

  if (!parsed.success) {
    return recipeFormError(parsed.error);
  }

  let recipeId: number;

  try {
    recipeId = await createRecipe(user.id, parsed.data);
  } catch {
    return {
      message: "Could not save this recipe. Try again.",
    };
  }

  revalidateRecipeLists();
  await queueToast("Recipe created.");
  redirect(`/recipes/${recipeId}`);
};

export { createRecipeAction };
