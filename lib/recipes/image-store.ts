import {
  recipeImageExtension,
  recipeImageRejection,
  recipeImageTypes,
} from "@/lib/recipes/image";

const recipeImageBucket = "recipe-images";

const storageEnv = () => {
  const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, "") ?? "";
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim() ?? "";

  if (!baseUrl || !secretKey) {
    return null;
  }

  return { baseUrl, secretKey };
};

const storageHeaders = (secretKey: string, contentType?: string) => {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${secretKey}`);
  headers.set("apikey", secretKey);

  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  return headers;
};

const recipeImagePathPattern = new RegExp(
  `^[0-9a-f-]{36}\\.(${Object.values(recipeImageTypes).join("|")})$`,
);

const objectUrl = (baseUrl: string, path?: string) => {
  const suffix = path ? `/${encodeURIComponent(path)}` : "";
  return `${baseUrl}/storage/v1/object/${recipeImageBucket}${suffix}`;
};

const saveRecipeImage = async (file: File) => {
  const env = storageEnv();
  const extension = recipeImageExtension(file.type);

  if (!env || recipeImageRejection(file) || !extension) {
    throw new Error("Recipe image upload failed.");
  }

  const path = `${crypto.randomUUID()}.${extension}`;
  const response = await fetch(objectUrl(env.baseUrl, path), {
    method: "POST",
    headers: storageHeaders(env.secretKey, file.type),
    body: file,
  });

  if (!response.ok) {
    throw new Error("Recipe image upload failed.");
  }

  return path;
};

const removeRecipeImage = async (path: string) => {
  const env = storageEnv();

  if (!env) {
    throw new Error("Recipe image could not be removed.");
  }

  const response = await fetch(objectUrl(env.baseUrl), {
    method: "DELETE",
    headers: storageHeaders(env.secretKey, "application/json"),
    body: JSON.stringify({ prefixes: [path] }),
  });

  if (response.status === 404) {
    return;
  }

  if (!response.ok) {
    throw new Error("Recipe image could not be removed.");
  }
};

const discardRecipeImage = async (path: string) => {
  try {
    await removeRecipeImage(path);
    return true;
  } catch {
    return false;
  }
};

const readRecipeImage = async (path: string) => {
  if (!recipeImagePathPattern.test(path)) {
    throw new Error("Recipe image was not found.");
  }

  const env = storageEnv();

  if (!env) {
    throw new Error("Recipe image was not found.");
  }

  const response = await fetch(objectUrl(env.baseUrl, path), {
    headers: storageHeaders(env.secretKey),
  });

  if (!response.ok) {
    throw new Error("Recipe image was not found.");
  }

  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("Content-Type") ?? "application/octet-stream",
  };
};

export {
  discardRecipeImage,
  readRecipeImage,
  removeRecipeImage,
  saveRecipeImage,
};
