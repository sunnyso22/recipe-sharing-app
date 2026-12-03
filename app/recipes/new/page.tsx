import { Suspense } from "react";

import { BackLink } from "@/components/back-link";
import { PageMain } from "@/components/page-main";
import {
  RecipeForm,
  RecipeFormSkeleton,
} from "@/components/recipes/recipe-form";
import { requireSignedInUser } from "@/lib/auth/session";

export const metadata = {
  title: "Add recipe",
};

const NewRecipeForm = async ({
  searchParams,
}: {
  searchParams: PageProps<"/recipes/new">["searchParams"];
}) => {
  await requireSignedInUser("/recipes/new", await searchParams);

  return <RecipeForm />;
};

const NewRecipePage = ({ searchParams }: PageProps<"/recipes/new">) => {
  return (
    <PageMain>
      <BackLink href="/recipes" />
      <h1 className="font-heading text-4xl tracking-tight">Add a recipe</h1>
      <Suspense fallback={<RecipeFormSkeleton />}>
        <NewRecipeForm searchParams={searchParams} />
      </Suspense>
    </PageMain>
  );
};

export { NewRecipeForm };
export default NewRecipePage;
