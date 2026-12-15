import { Suspense } from "react";

import { HomeHero } from "@/components/home/hero";
import { HomeHighlights } from "@/components/home/highlights";
import {
  RecipeGrid,
  RecipeGridSkeleton,
} from "@/components/recipes/recipe-grid";

const Home = ({
  searchParams = Promise.resolve({}),
}: PageProps<"/">) => {
  return (
    <main className="flex flex-1 flex-col">
      <HomeHero />
      <div className="mx-auto w-full max-w-6xl px-6 pb-20">
        <Suspense fallback={<RecipeGridSkeleton />}>
          <RecipeGrid
            pathname="/"
            searchParams={searchParams}
            source="all"
          />
        </Suspense>
      </div>
      <HomeHighlights />
    </main>
  );
};

export default Home;
