import { getRecipeByParam } from "@/db/queries/recipes";
import { readRecipeImage } from "@/lib/recipes/image-store";

const GET = async (
  _request: Request,
  context: { params: Promise<{ id: string }> },
) => {
  const { id } = await context.params;
  const recipe = await getRecipeByParam(id);

  if (!recipe) {
    return new Response(null, { status: 404 });
  }

  try {
    const image = await readRecipeImage(recipe.imagePath);
    return new Response(image.bytes, {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
};

export { GET };
