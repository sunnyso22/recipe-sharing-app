import assert from "node:assert/strict";

import { act } from "react";

const chooseRecipeImageFile = (file: File) => {
  const input = document.querySelector('input[type="file"]');
  assert.ok(input instanceof HTMLInputElement);
  Object.defineProperty(input, "files", {
    configurable: true,
    value: {
      0: file,
      length: 1,
      item: (index: number) => (index === 0 ? file : null),
    },
  });

  const propsKey = Object.keys(input).find((key) =>
    key.startsWith("__reactProps"),
  );
  const props = propsKey
    ? (
        input as unknown as Record<
          string,
          { onChange?: (event: unknown) => void } | undefined
        >
      )[propsKey]
    : undefined;

  act(() => {
    props?.onChange?.({
      target: input,
      currentTarget: input,
    });
  });
};

export { chooseRecipeImageFile };
