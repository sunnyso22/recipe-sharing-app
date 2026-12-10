import * as z from "zod";

import { firstIssueMessage } from "@/lib/forms";
import {
  COOK_TIME_LIMIT,
  CUISINE_LIMIT,
  DESCRIPTION_LIMIT,
  INSTRUCTION_LIMIT,
  LIST_LIMIT,
  SERVINGS_MAX,
  TEXT_LIMIT,
} from "@/lib/recipes/limits";

const limitedText = (emptyMessage: string, limit = TEXT_LIMIT) => {
  return z
    .string()
    .trim()
    .min(1, emptyMessage)
    .max(limit, `Use ${limit} characters or fewer.`);
};

const quantitySchema = (emptyName: string) => {
  return z.object({
    name: limitedText(emptyName),
    quantity: limitedText("Enter a quantity."),
  });
};

const emptyQuantity = () => {
  return { name: "", quantity: "" };
};

const emptyInstruction = () => {
  return { description: "" };
};

const wholeNumber = (blank: string, invalid: string, max: number) => {
  return z
    .string()
    .trim()
    .min(1, blank)
    .regex(/^\d+$/, invalid)
    .refine((value) => {
      const parsed = Number(value);
      return parsed >= 1 && parsed <= max;
    }, invalid)
    .transform((value) => String(Number(value)));
};

const ingredientsSchema = quantitySchema("Enter an ingredient.");

const recipeFormSchema = z.object({
  title: limitedText("Enter a title."),
  description: z
    .string()
    .trim()
    .min(1, "Enter a description.")
    .max(DESCRIPTION_LIMIT, `Use ${DESCRIPTION_LIMIT} characters or fewer.`),
  cuisine: limitedText("Enter the cuisine.", CUISINE_LIMIT),
  servings: wholeNumber(
    "Enter the servings.",
    `Enter a whole number from 1 to ${SERVINGS_MAX}.`,
    SERVINGS_MAX,
  ),
  cookTime: limitedText("Enter the cook time.", COOK_TIME_LIMIT),
  ingredients: z
    .array(ingredientsSchema)
    .min(1, "Enter an ingredient.")
    .max(LIST_LIMIT, `Add ${LIST_LIMIT} ingredients or fewer.`),
  instructions: z
    .array(
      z.object({
        description: z
          .string()
          .trim()
          .min(1, "Enter this step.")
          .max(INSTRUCTION_LIMIT, `Use ${INSTRUCTION_LIMIT} characters or fewer.`),
      }),
    )
    .min(1, "Add at least one instruction.")
    .max(LIST_LIMIT, `Add ${LIST_LIMIT} steps or fewer.`),
});

type RecipeFormValues = z.infer<typeof recipeFormSchema>;

type RecipeFormSubmission = RecipeFormValues & {
  image?: File | null;
};

type RecipeFormState = {
  message: string;
};

const recipeFormError = (error: z.ZodError): RecipeFormState => {
  return {
    message: firstIssueMessage(error),
  };
};

export {
  COOK_TIME_LIMIT,
  CUISINE_LIMIT,
  DESCRIPTION_LIMIT,
  emptyInstruction,
  emptyQuantity,
  INSTRUCTION_LIMIT,
  recipeFormError,
  recipeFormSchema,
};
export type { RecipeFormState, RecipeFormSubmission, RecipeFormValues };
