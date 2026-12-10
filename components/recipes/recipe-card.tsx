import Link from "next/link";

import { RecipeEngagement } from "@/components/recipes/recipe-engagement";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";

type RecipeCardProps = {
  id: number;
  title: string;
  likeCount: number;
  liked: boolean;
  bookmarked: boolean;
  eager?: boolean;
};

const RecipeCard = ({
  id,
  title,
  likeCount,
  liked,
  bookmarked,
  eager = false,
}: RecipeCardProps) => {
  return (
    <Card className="relative h-full pt-0 transition-shadow hover:shadow-lg">
      <div className="aspect-3/2 overflow-hidden">
        {/* The src is this app's recipe image route. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/recipes/${id}/image`}
          alt={title}
          className="h-full w-full object-cover"
          loading={eager ? "eager" : "lazy"}
        />
      </div>
      <CardHeader className="items-center">
        <CardTitle className="pe-6 text-xl">
          <h2>
            <Link
              href={`/recipes/${id}`}
              className="rounded-md outline-none after:absolute after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/30"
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
