"use server";

import { redirect } from "next/navigation";

import { setRecipeBookmark, setRecipeLike } from "@/db/queries/engagement";
import { deleteRecipe, getRecipeByParam } from "@/db/queries/recipes";
import { getSignedInUser, requireSignedInUser } from "@/lib/auth/session";
import { parseRecipeId } from "@/lib/recipes";
import { discardRecipeImage } from "@/lib/recipes/image-store";
import { cookbookPath } from "@/lib/recipes/pagination";
import { revalidateRecipe } from "@/lib/recipes/revalidate";
import { queueToast } from "@/lib/toast";

type DeleteRecipeState = {
  message: string;
};

const deleteFailure = "Could not delete this recipe. Try again.";

const deleteRecipeAction = async (
  _state: DeleteRecipeState,
  formData: FormData,
): Promise<DeleteRecipeState> => {
  const recipeId = parseRecipeId(String(formData.get("recipeId") ?? ""));

  if (recipeId === null) {
    return { message: deleteFailure };
  }

  const user = await getSignedInUser();

  if (!user) {
    return { message: deleteFailure };
  }

  let imagePath = "";

  try {
    const recipe = await getRecipeByParam(String(recipeId));

    if (!recipe || recipe.userId !== user.id) {
      return { message: deleteFailure };
    }

    imagePath = recipe.imagePath;
  } catch {
    return { message: deleteFailure };
  }

  const removed = await discardRecipeImage(imagePath);

  if (!removed) {
    return { message: deleteFailure };
  }

  try {
    const deleted = await deleteRecipe(recipeId, user.id);

    if (!deleted) {
      return { message: deleteFailure };
    }
  } catch {
    return { message: deleteFailure };
  }

  revalidateRecipe(recipeId);
  await queueToast("Recipe deleted.");
  redirect(cookbookPath(user.id));
};

type EngagementState = {
  message: string;
};

const engagementRecipeId = (recipeId: number) => {
  if (typeof recipeId !== "number") {
    return null;
  }

  return parseRecipeId(String(recipeId));
};

const setEngagement = async (
  recipeId: number,
  active: boolean,
  returnPath: string | undefined,
  save: (id: number, userId: string, active: boolean) => Promise<boolean>,
  failureMessage: string,
): Promise<EngagementState> => {
  const id = engagementRecipeId(recipeId);

  if (id === null || typeof active !== "boolean") {
    return { message: "This recipe could not be updated." };
  }

  const user = await requireSignedInUser(returnPath || `/recipes/${id}`);

  try {
    const saved = await save(id, user.id, active);

    if (!saved) {
      return { message: "This recipe could not be updated." };
    }
  } catch {
    return { message: failureMessage };
  }

  revalidateRecipe(id);
  return { message: "" };
};

const setRecipeLikeAction = async (
  recipeId: number,
  liked: boolean,
  returnPath?: string,
): Promise<EngagementState> => {
  return setEngagement(
    recipeId,
    liked,
    returnPath,
    setRecipeLike,
    "Could not update your like. Try again.",
  );
};

const bookmarkFailure = "Could not update your bookmark. Try again.";

const setRecipeBookmarkAction = async (
  recipeId: number,
  bookmarked: boolean,
  returnPath?: string,
): Promise<EngagementState> => {
  const result = await setEngagement(
    recipeId,
    bookmarked,
    returnPath,
    setRecipeBookmark,
    bookmarkFailure,
  );

  if (result.message) {
    return { message: bookmarkFailure };
  }

  return result;
};

export { deleteRecipeAction, setRecipeBookmarkAction, setRecipeLikeAction };
export type { DeleteRecipeState, EngagementState };
