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
import { removeRecipeImage, saveRecipeImage } from "@/lib/recipes/image-store";
import { revalidateRecipe } from "@/lib/recipes/revalidate";
import { queueToast } from "@/lib/toast";

const updateFailure = {
  message: "This recipe could not be updated.",
};

const discardUploadedImage = async (path: string) => {
  try {
    await removeRecipeImage(path);
  } catch {
    // The recipe was not updated. A failed cleanup still reports that.
  }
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
        await discardUploadedImage(uploadedPath);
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
      await discardUploadedImage(uploadedPath);
    }

    return updateFailure;
  }

  if (updatedId === null) {
    if (uploadedPath) {
      await discardUploadedImage(uploadedPath);
    }

    return updateFailure;
  }

  if (uploadedPath && previousPath && previousPath !== uploadedPath) {
    try {
      await removeRecipeImage(previousPath);
    } catch {
      // The recipe now uses the replacement. A failed cleanup still reports success.
    }
  }

  revalidateRecipe(updatedId);
  await queueToast("Recipe updated.");
  redirect(`/recipes/${updatedId}`);
};

export { updateRecipeAction };
