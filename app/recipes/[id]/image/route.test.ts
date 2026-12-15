import assert from "node:assert/strict";

import { mock, test } from "bun:test";

const storageUrl = "https://storage.example.test";
const storageSecret = "test-secret-key";
process.env.SUPABASE_URL = storageUrl;
process.env.SUPABASE_SECRET_KEY = storageSecret;

const imagePath = "11111111-1111-4111-8111-111111111111.jpg";
const imageBytes = Uint8Array.from([1, 2, 3, 4]);
const fetchedUrls: string[] = [];

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  fetchedUrls.push(url);
  const headers = new Headers(init?.headers);

  if (
    headers.get("Authorization") !== `Bearer ${storageSecret}` ||
    headers.get("apikey") !== storageSecret
  ) {
    return new Response(null, { status: 401 });
  }

  if (url === `${storageUrl}/storage/v1/object/recipe-images/${imagePath}`) {
    return new Response(imageBytes, {
      headers: { "Content-Type": "image/jpeg" },
    });
  }

  return new Response(null, { status: 404 });
};

mock.module("@/db/queries/recipes", () => ({
  getRecipeByParam: async (id: string) => {
    if (id === "7") {
      return {
        id: 7,
        userId: "user_ada",
        title: "Tomato soup",
        imagePath,
      };
    }

    if (id === "8") {
      return {
        id: 8,
        userId: "user_ada",
        title: "Tomato soup",
        imagePath: "../secret",
      };
    }

    return null;
  },
}));

const { GET } = await import("@/app/recipes/[id]/image/route");

const readImage = (id: string) => {
  return GET(new Request(`http://localhost/recipes/${id}/image`), {
    params: Promise.resolve({ id }),
  });
};

test("anyone who can open a recipe can read its recipe image", async () => {
  fetchedUrls.length = 0;
  const response = await readImage("7");
  const body = new Uint8Array(await response.arrayBuffer());

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual([...body], [...imageBytes]);
  assert.deepEqual(fetchedUrls, [
    `${storageUrl}/storage/v1/object/recipe-images/${imagePath}`,
  ]);
});

test("an unknown recipe image is not found", async () => {
  fetchedUrls.length = 0;
  const response = await readImage("missing");

  assert.equal(response.status, 404);
  assert.deepEqual(fetchedUrls, []);
});

test("a recipe image path outside this app is not fetched", async () => {
  fetchedUrls.length = 0;
  const response = await readImage("8");

  assert.equal(response.status, 404);
  assert.deepEqual(fetchedUrls, []);
});
