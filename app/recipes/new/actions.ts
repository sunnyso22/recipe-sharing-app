"use server";

import { redirect } from "next/navigation";

import { createRecipe } from "@/db/queries/recipes";
import { requireSignedInUser } from "@/lib/auth/session";
import {
  recipeFormError,
  recipeFormSchema,
  type RecipeFormState,
  type RecipeFormSubmission,
} from "@/lib/recipes/form";
import { recipeImageRejection } from "@/lib/recipes/image";
import { removeRecipeImage, saveRecipeImage } from "@/lib/recipes/image-store";
import { revalidateRecipeLists } from "@/lib/recipes/revalidate";
import { queueToast } from "@/lib/toast";

const saveFailure = {
  message: "Could not save this recipe. Try again.",
};

const createRecipeAction = async (
  _state: RecipeFormState,
  input: RecipeFormSubmission,
): Promise<RecipeFormState> => {
  const user = await requireSignedInUser("/recipes/new");
  const parsed = recipeFormSchema.safeParse(input);

  if (!parsed.success) {
    return recipeFormError(parsed.error);
  }

  const image = input.image;

  if (!image || recipeImageRejection(image)) {
    return saveFailure;
  }

  let imagePath: string;

  try {
    imagePath = await saveRecipeImage(image);
  } catch {
    return saveFailure;
  }

  let recipeId: number;

  try {
    recipeId = await createRecipe(user.id, {
      ...parsed.data,
      imagePath,
    });
  } catch {
    try {
      await removeRecipeImage(imagePath);
    } catch {
      // The recipe was not saved. A failed cleanup still reports that.
    }

    return saveFailure;
  }

  revalidateRecipeLists();
  await queueToast("Recipe created.");
  redirect(`/recipes/${recipeId}`);
};

export { createRecipeAction };
