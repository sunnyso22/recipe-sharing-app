const RECIPE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const recipeImageContentTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const recipeImageRejection = (file: { type: string; size: number }) => {
  if (!recipeImageContentTypes.has(file.type)) {
    return "Use a JPEG, PNG, or WebP image.";
  }

  if (file.size > RECIPE_IMAGE_MAX_BYTES) {
    return "Use an image of 5 MB or smaller.";
  }

  return "";
};

export { RECIPE_IMAGE_MAX_BYTES, recipeImageRejection };
