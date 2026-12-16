import { eq } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { user } from "@/db/schema";

const unknownAuthor = "Unknown";

const getCookbookOwner = cache(async (userId: string) => {
  const id = userId.trim();

  if (id.length === 0) {
    return null;
  }

  const [row] = await db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  const displayName = row?.name.trim() ?? "";

  if (!row || displayName.length === 0) {
    return null;
  }

  return {
    id: row.id,
    displayName,
  };
});

const getRecipeAuthorName = async (userId: string | null) => {
  if (!userId) {
    return unknownAuthor;
  }

  const [author] = await db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  const name = author?.name.trim() ?? "";
  return name.length > 0 ? name : unknownAuthor;
};

export { getCookbookOwner, getRecipeAuthorName };
