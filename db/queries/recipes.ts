import { and, eq } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import {
  fetchRecipeListPage,
  type RecipeListScope,
} from "@/db/queries/recipe-list";
import {
  ingredientsTable,
  instructionsTable,
  recipesTable,
} from "@/db/schema";
import { parseRecipeId } from "@/lib/recipes";

const loadRecipeListPage = (
  scope: RecipeListScope,
  page: number | null,
) => {
  return fetchRecipeListPage(db, scope, page);
};

const getRecipe = cache((recipeId: number) => {
  return db.query.recipesTable.findFirst({
    where: { id: recipeId },
    with: {
      ingredients: {
        orderBy: { id: "asc" },
      },
      instructions: {
        orderBy: { stepNumber: "asc" },
      },
    },
  });
});

type RecipeDetails = NonNullable<Awaited<ReturnType<typeof getRecipe>>>;

const getRecipeByParam = async (id: string) => {
  const recipeId = parseRecipeId(id);

  if (recipeId === null) {
    return null;
  }

  return (await getRecipe(recipeId)) ?? null;
};

type QuantityInput = {
  name: string;
  quantity: string;
};

type NewRecipe = {
  title: string;
  description: string;
  cuisine: string;
  servings: string;
  cookTime: string;
  ingredients: QuantityInput[];
  instructions: { description: string }[];
};

const cuisineServingsAndCookTime = (recipe: NewRecipe) => {
  return {
    cuisine: recipe.cuisine,
    servings: Number(recipe.servings),
    cookTime: recipe.cookTime,
  };
};

type RecipeTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const quantityRows = (recipeId: number, rows: QuantityInput[]) => {
  return rows.map((row) => ({
    recipeId,
    name: row.name,
    quantity: row.quantity,
  }));
};

const insertRecipeChildren = async (
  tx: RecipeTransaction,
  recipeId: number,
  recipe: NewRecipe,
) => {
  await tx
    .insert(ingredientsTable)
    .values(quantityRows(recipeId, recipe.ingredients));

  await tx.insert(instructionsTable).values(
    recipe.instructions.map((instruction, index) => ({
      recipeId,
      stepNumber: index + 1,
      description: instruction.description,
    })),
  );
};

const clearRecipeChildren = async (
  tx: RecipeTransaction,
  recipeId: number,
) => {
  await tx
    .delete(ingredientsTable)
    .where(eq(ingredientsTable.recipeId, recipeId));
  await tx
    .delete(instructionsTable)
    .where(eq(instructionsTable.recipeId, recipeId));
};

const createRecipe = (
  userId: string,
  recipe: NewRecipe & { imagePath: string },
) => {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(recipesTable)
      .values({
        userId,
        title: recipe.title,
        description: recipe.description,
        imagePath: recipe.imagePath,
        ...cuisineServingsAndCookTime(recipe),
      })
      .returning({ id: recipesTable.id });

    if (!created) {
      throw new Error("Recipe was not created");
    }

    await insertRecipeChildren(tx, created.id, recipe);

    return created.id;
  });
};

const updateRecipe = (
  recipeId: number,
  actorId: string,
  recipe: NewRecipe & { imagePath?: string },
) => {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(recipesTable)
      .set({
        title: recipe.title,
        description: recipe.description,
        ...cuisineServingsAndCookTime(recipe),
        ...(recipe.imagePath ? { imagePath: recipe.imagePath } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(recipesTable.id, recipeId), eq(recipesTable.userId, actorId)),
      )
      .returning({ id: recipesTable.id });

    if (!updated) {
      return null;
    }

    await clearRecipeChildren(tx, recipeId);
    await insertRecipeChildren(tx, recipeId, recipe);

    return updated.id;
  });
};

const listRecipeImagePaths = async (userId: string) => {
  const rows = await db
    .select({ imagePath: recipesTable.imagePath })
    .from(recipesTable)
    .where(eq(recipesTable.userId, userId));

  return rows.map((row) => row.imagePath);
};

const deleteRecipe = async (recipeId: number, actorId: string) => {
  const [deleted] = await db
    .delete(recipesTable)
    .where(and(eq(recipesTable.id, recipeId), eq(recipesTable.userId, actorId)))
    .returning({ id: recipesTable.id, imagePath: recipesTable.imagePath });

  return deleted ?? null;
};

export {
  createRecipe,
  deleteRecipe,
  getRecipe,
  getRecipeByParam,
  listRecipeImagePaths,
  loadRecipeListPage,
  updateRecipe,
};
export type { RecipeDetails, RecipeListScope };
