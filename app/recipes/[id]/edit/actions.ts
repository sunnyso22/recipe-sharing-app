"use server";

import { redirect } from "next/navigation";

import { getRecipeByParam, updateRecipe } from "@/db/queries/recipes";
import { requireSignedInUser } from "@/lib/auth/session";
import { parseRecipeId } from "@/lib/recipes";
import {
  recipeFormError,
  recipeFormSchema,
  type RecipeFormState,
  type RecipeFormSubmission,
} from "@/lib/recipes/form";
import { recipeImageRejection } from "@/lib/recipes/image";
import { discardRecipeImage, saveRecipeImage } from "@/lib/recipes/image-store";
import { revalidateRecipe } from "@/lib/recipes/revalidate";
import { queueToast } from "@/lib/toast";

const updateFailure = {
  message: "This recipe could not be updated.",
};

const updateRecipeAction = async (
  recipeId: number,
  _state: RecipeFormState,
  input: RecipeFormSubmission,
): Promise<RecipeFormState> => {
  const user = await requireSignedInUser(`/recipes/${recipeId}/edit`);

  if (parseRecipeId(String(recipeId)) === null) {
    return updateFailure;
  }

  const parsed = recipeFormSchema.safeParse(input);

  if (!parsed.success) {
    return recipeFormError(parsed.error);
  }

  const image = input.image;
  let uploadedPath = "";
  let previousPath = "";

  if (image) {
    if (recipeImageRejection(image)) {
      return updateFailure;
    }

    try {
      const previous = await getRecipeByParam(String(recipeId));
      previousPath = previous?.imagePath ?? "";
      uploadedPath = await saveRecipeImage(image);
    } catch {
      if (uploadedPath) {
        await discardRecipeImage(uploadedPath);
      }

      return updateFailure;
    }
  }

  let updatedId: number | null;

  try {
    updatedId = await updateRecipe(recipeId, user.id, {
      ...parsed.data,
      ...(uploadedPath ? { imagePath: uploadedPath } : {}),
    });
  } catch {
    if (uploadedPath) {
      await discardRecipeImage(uploadedPath);
    }

    return updateFailure;
  }

  if (updatedId === null) {
    if (uploadedPath) {
      await discardRecipeImage(uploadedPath);
    }

    return updateFailure;
  }

  if (uploadedPath && previousPath && previousPath !== uploadedPath) {
    const removed = await discardRecipeImage(previousPath);

    if (!removed) {
      try {
        const restored = await updateRecipe(recipeId, user.id, {
          ...parsed.data,
          imagePath: previousPath,
        });

        if (restored !== null) {
          await discardRecipeImage(uploadedPath);
        }
      } catch {
        // The recipe still points at the replacement. Report the failed update.
      }

      return updateFailure;
    }
  }

  revalidateRecipe(updatedId);
  await queueToast("Recipe updated.");
  redirect(`/recipes/${updatedId}`);
};

export { updateRecipeAction };
