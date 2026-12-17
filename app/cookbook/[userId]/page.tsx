import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageMain } from "@/components/page-main";
import { RecipeCatalog } from "@/components/recipes/recipe-catalog";
import {
  RecipeGrid,
  RecipeGridSkeleton,
} from "@/components/recipes/recipe-grid";
import { buttonVariants } from "@/components/ui/button";
import { getCookbookOwner } from "@/db/queries/accounts";
import { getSignedInUser } from "@/lib/auth/session";
import { cookbookPath } from "@/lib/recipes/pagination";

const cookbookTitle = (displayName: string) => {
  return `${displayName}'s cookbook`;
};

const cookbookDescription = "Browse every recipe in this cookbook.";

export const generateMetadata = async ({
  params,
}: PageProps<"/cookbook/[userId]">): Promise<Metadata> => {
  const { userId } = await params;
  const owner = await getCookbookOwner(userId);

  if (!owner) {
    return { title: "Cookbook not found" };
  }

  return { title: { absolute: cookbookTitle(owner.displayName) } };
};

const OwnerCookbookFallback = () => {
  return (
    <PageMain>
      <div className="flex flex-col gap-2">
        <div className="h-10 w-72 animate-pulse rounded-md bg-muted" />
        <div className="h-5 w-80 animate-pulse rounded-md bg-muted" />
      </div>
      <RecipeGridSkeleton />
    </PageMain>
  );
};

const OwnerCookbook = async ({
  params,
  searchParams,
}: {
  params: PageProps<"/cookbook/[userId]">["params"];
  searchParams: PageProps<"/cookbook/[userId]">["searchParams"];
}) => {
  const { userId } = await params;
  const owner = await getCookbookOwner(userId);

  if (!owner) {
    notFound();
  }

  const signedInUser = await getSignedInUser();
  const action =
    signedInUser?.id === owner.id ? (
      <Link href="/recipes/new" className={buttonVariants()}>
        <Plus />
        Add recipe
      </Link>
    ) : null;

  return (
    <RecipeCatalog
      title={cookbookTitle(owner.displayName)}
      description={cookbookDescription}
      action={action}
    >
      <RecipeGrid
        pathname={cookbookPath(owner.id)}
        searchParams={searchParams}
        userId={owner.id}
        source="owned"
        emptyMessage="No recipe added yet."
      />
    </RecipeCatalog>
  );
};

const OwnerCookbookPage = ({
  params,
  searchParams,
}: PageProps<"/cookbook/[userId]">) => {
  return (
    <Suspense fallback={<OwnerCookbookFallback />}>
      <OwnerCookbook params={params} searchParams={searchParams} />
    </Suspense>
  );
};

export default OwnerCookbookPage;
