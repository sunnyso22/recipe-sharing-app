import { RecipeCatalog } from "@/components/recipes/recipe-catalog";
import { RecipeGrid } from "@/components/recipes/recipe-grid";

export const metadata = {
  title: "Explore",
};

const RecipesPage = ({ searchParams }: PageProps<"/recipes">) => {
  return (
    <RecipeCatalog
      title="Explore"
      description="Explore recipes from kitchens near and far."
    >
      <RecipeGrid pathname="/recipes" searchParams={searchParams} />
    </RecipeCatalog>
  );
};

export default RecipesPage;
