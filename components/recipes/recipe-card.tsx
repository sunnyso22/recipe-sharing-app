import Link from "next/link";

import { RecipeEngagement } from "@/components/recipes/recipe-engagement";
import { RecipeImage } from "@/components/recipes/recipe-image";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { recipeImageAddress } from "@/lib/recipes/image";

type RecipeCardProps = {
  id: number;
  title: string;
  imagePath: string;
  likeCount: number;
  liked: boolean;
  bookmarked: boolean;
  eager?: boolean;
};

const RecipeCard = ({
  id,
  title,
  imagePath,
  likeCount,
  liked,
  bookmarked,
  eager = false,
}: RecipeCardProps) => {
  return (
    <Card className="relative h-full pt-0 transition-shadow hover:shadow-lg">
      <RecipeImage
        src={recipeImageAddress(id, imagePath)}
        alt={title}
        loading={eager ? "eager" : "lazy"}
      />
      <CardHeader className="items-center">
        <CardTitle className="pe-6 text-xl">
          <h2>
            <Link
              href={`/recipes/${id}`}
              className="cursor-pointer rounded-md outline-none after:absolute after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              {title}
            </Link>
          </h2>
        </CardTitle>
        <CardAction className="relative z-10 row-span-1 self-center">
          <RecipeEngagement
            compact
            showBookmark={false}
            recipeId={id}
            returnPath={`/recipes/${id}`}
            likeCount={likeCount}
            liked={liked}
            bookmarked={bookmarked}
          />
        </CardAction>
      </CardHeader>
    </Card>
  );
};

const RecipeCardSkeleton = () => {
  return (
    <Card className="pt-0">
      <div className="aspect-3/2 animate-pulse rounded-t-4xl bg-muted" />
      <CardHeader className="items-center">
        <div className="h-6 w-2/3 animate-pulse rounded-md bg-muted" />
        <CardAction className="row-span-1 self-center">
          <div className="size-9 animate-pulse rounded-full bg-muted" />
        </CardAction>
      </CardHeader>
    </Card>
  );
};

export { RecipeCard, RecipeCardSkeleton };
