const recipeImageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

const RECIPE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const recipeImageAddress = (id: number, imagePath: string) => {
  return `/recipes/${id}/image?path=${encodeURIComponent(imagePath)}`;
};

const recipeImageExtension = (type: string) => {
  if (!(type in recipeImageTypes)) {
    return "";
  }

  return recipeImageTypes[type as keyof typeof recipeImageTypes];
};

const recipeImageRejection = (file: { type: string; size: number }) => {
  if (!recipeImageExtension(file.type)) {
    return "Use a JPEG, PNG, or WebP image.";
  }

  if (file.size > RECIPE_IMAGE_MAX_BYTES) {
    return "Use an image of 5 MB or smaller.";
  }

  return "";
};

export {
  recipeImageAddress,
  recipeImageExtension,
  recipeImageRejection,
  recipeImageTypes,
};
