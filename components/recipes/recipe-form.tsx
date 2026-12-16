"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import {
  type ReactNode,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type Control,
  Controller,
  type FieldPath,
  type FieldPathValue,
  useFieldArray,
  useForm,
} from "react-hook-form";

import { createRecipeAction } from "@/app/recipes/new/actions";
import { overviewLayoutClassName } from "@/components/recipes/overview-layout";
import { RecipeImage } from "@/components/recipes/recipe-image";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  COOK_TIME_LIMIT,
  CUISINE_LIMIT,
  DESCRIPTION_LIMIT,
  emptyInstruction,
  emptyQuantity,
  INSTRUCTION_LIMIT,
  recipeFormSchema,
  type RecipeFormState,
  type RecipeFormSubmission,
  type RecipeFormValues,
} from "@/lib/recipes/form";
import {
  recipeImageRejection,
  recipeImageTypes,
} from "@/lib/recipes/image";
import { toastActionMessage } from "@/lib/toast-action";
import { cn } from "@/lib/utils";

type RecipeTextPath = {
  [Path in FieldPath<RecipeFormValues>]: FieldPathValue<
    RecipeFormValues,
    Path
  > extends string
    ? Path
    : never;
}[FieldPath<RecipeFormValues>];

const emptyRecipe: RecipeFormValues = {
  title: "",
  description: "",
  cuisine: "",
  servings: "",
  cookTime: "",
  ingredients: [emptyQuantity()],
  instructions: [emptyInstruction()],
};

const listErrorMessage = (error: unknown) => {
  if (!error || typeof error !== "object") {
    return "";
  }

  const record = error as { message?: unknown; root?: { message?: unknown } };

  if (typeof record.message === "string" && record.message.length > 0) {
    return record.message;
  }

  return typeof record.root?.message === "string" ? record.root.message : "";
};

const cloneRecipeValues = (values: RecipeFormValues): RecipeFormValues => {
  return {
    title: values.title,
    description: values.description,
    cuisine: values.cuisine,
    servings: values.servings,
    cookTime: values.cookTime,
    ingredients: values.ingredients.map((item) => ({ ...item })),
    instructions: values.instructions.map((item) => ({ ...item })),
  };
};

const RecipeForm = ({
  action = createRecipeAction,
  defaultValues = emptyRecipe,
  submitLabel = "Save",
  savedRecipeImage,
}: {
  action?: (
    state: RecipeFormState,
    values: RecipeFormSubmission,
  ) => Promise<RecipeFormState>;
  defaultValues?: RecipeFormValues;
  submitLabel?: string;
  savedRecipeImage?: {
    src: string;
    alt: string;
  };
}) => {
  const [, submitRecipe, pending] = useActionState(
    (state: RecipeFormState, values: RecipeFormSubmission) =>
      toastActionMessage(action(state, values)),
    {
      message: "",
    },
  );
  const form = useForm<RecipeFormValues>({
    resolver: zodResolver(recipeFormSchema),
    defaultValues: cloneRecipeValues(defaultValues),
  });
  const ingredients = useFieldArray({
    control: form.control,
    name: "ingredients",
  });
  const instructions = useFieldArray({
    control: form.control,
    name: "instructions",
  });
  const listMessage =
    listErrorMessage(form.formState.errors.ingredients) ||
    listErrorMessage(form.formState.errors.instructions);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef("");
  const [recipeImage, setRecipeImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewMessage, setPreviewMessage] = useState("");
  const [missingImageBlocksSave, setMissingImageBlocksSave] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const showRecipeImage = (file: File) => {
    const rejection = recipeImageRejection(file);

    setMissingImageBlocksSave(false);

    if (rejection) {
      setPreviewMessage(rejection);
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }

    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;
    setRecipeImage(file);
    setPreviewUrl(nextUrl);
    setPreviewMessage("");
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        const imageMissing = !savedRecipeImage && !recipeImage;

        if (imageMissing) {
          setPreviewMessage("Add a recipe image.");
          setMissingImageBlocksSave(true);
        }

        void form.handleSubmit((values) => {
          if (imageMissing) {
            return;
          }

          startTransition(() => {
            submitRecipe({ ...values, image: recipeImage });
          });
        })(event);
      }}
    >
      <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <Card
          aria-invalid={missingImageBlocksSave}
          className="overflow-hidden p-0 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"
        >
          <button
            type="button"
            aria-label="Upload a recipe image"
            className="relative flex aspect-3/2 h-full w-full cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden bg-muted px-6 text-center text-muted-foreground transition-colors hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_5%)] hover:[&_img]:brightness-90 [&_img]:transition-[filter]"
            onClick={() => {
              fileInput.current?.click();
            }}
          >
            {previewUrl || savedRecipeImage ? (
              <RecipeImage
                src={previewUrl || savedRecipeImage?.src || ""}
                alt={previewUrl ? "" : (savedRecipeImage?.alt ?? "")}
                className="absolute inset-0"
              />
            ) : (
              <>
                <ImagePlus className="size-8" aria-hidden />
                <p>Upload a recipe image</p>
              </>
            )}
            {previewMessage ? (
              <p className="relative z-10 max-w-sm text-sm text-destructive">
                {previewMessage}
              </p>
            ) : null}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={Object.keys(recipeImageTypes).join(",")}
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";

              if (file) {
                showRecipeImage(file);
              }
            }}
          />
        </Card>
        <Card>
          <CardContent className="flex min-h-0 flex-1 flex-col">
            <FieldGroup className="min-h-0 flex-1 gap-4">
              <RecipeTextField
                control={form.control}
                name="title"
                label="Title"
                placeholder="Weeknight tomato pasta"
                maxLength={255}
              />
              <RecipeTextField
                control={form.control}
                name="description"
                label="Description"
                placeholder="A short note on what makes this recipe worth cooking."
                multiline
                fill
                maxLength={DESCRIPTION_LIMIT}
              />
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      <div className={overviewLayoutClassName}>
        <Card>
          <CardContent>
            <FieldSet className="gap-4">
              <FieldLegend>
                <h2 className="font-heading text-2xl font-medium">Overview</h2>
              </FieldLegend>
              <FieldGroup className="gap-4">
                <RecipeTextField
                  control={form.control}
                  name="cuisine"
                  label="Cuisine"
                  placeholder="Italian"
                  maxLength={CUISINE_LIMIT}
                />
                <RecipeTextField
                  control={form.control}
                  name="servings"
                  label="Servings"
                  placeholder="4"
                  inputMode="numeric"
                />
                <RecipeTextField
                  control={form.control}
                  name="cookTime"
                  label="Cook time"
                  placeholder="30 mins"
                  maxLength={COOK_TIME_LIMIT}
                />
              </FieldGroup>
            </FieldSet>
          </CardContent>
        </Card>
        <QuantityFields
          title="Ingredients"
          rows={ingredients.fields}
          removeLabel="Remove ingredient"
          onAdd={() => {
            ingredients.append(emptyQuantity());
          }}
          onRemove={ingredients.remove}
          renderName={(index) => (
            <RecipeTextField
              control={form.control}
              name={`ingredients.${index}.name`}
              label="Name"
              placeholder={index === 0 ? "Tomatoes" : undefined}
              hideLabel
              maxLength={255}
            />
          )}
          renderQuantity={(index) => (
            <RecipeTextField
              control={form.control}
              name={`ingredients.${index}.quantity`}
              label="Quantity"
              placeholder={index === 0 ? "4" : undefined}
              hideLabel
              maxLength={255}
            />
          )}
        />
      </div>

      <Card>
        <CardContent>
          <FieldSet className="gap-4">
            <FieldLegend>
              <h2 className="font-heading text-2xl font-medium">
                Instructions
              </h2>
            </FieldLegend>
            <FieldGroup className="gap-4">
              {instructions.fields.map((instruction, index) => (
                <div key={instruction.id} className="flex items-start gap-3">
                  <span className="mt-2 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <RecipeTextField
                      control={form.control}
                      name={`instructions.${index}.description`}
                      label={`Step ${index + 1}`}
                      placeholder={
                        index === 0
                          ? "Simmer until the sauce thickens."
                          : undefined
                      }
                      hideLabel
                      multiline
                      maxLength={INSTRUCTION_LIMIT}
                    />
                  </div>
                  {instructions.fields.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-1"
                      aria-label={`Remove step ${index + 1}`}
                      onClick={() => {
                        instructions.remove(index);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              ))}
            </FieldGroup>
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() => {
                instructions.append(emptyInstruction());
              }}
            >
              <Plus />
              Add
            </Button>
          </FieldSet>
        </CardContent>
      </Card>

      {listMessage ? <FieldError>{listMessage}</FieldError> : null}

      <div className="flex justify-end">
        <Button type="submit" size="lg" className="relative" disabled={pending}>
          <span className={pending ? "invisible" : undefined}>{submitLabel}</span>
          {pending ? (
            <Spinner className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          ) : null}
        </Button>
      </div>
    </form>
  );
};

const RecipeTextField = ({
  control,
  name,
  label,
  placeholder,
  hideLabel = false,
  multiline = false,
  fill = false,
  maxLength,
  inputMode,
}: {
  control: Control<RecipeFormValues>;
  name: RecipeTextPath;
  label: string;
  placeholder?: string;
  hideLabel?: boolean;
  multiline?: boolean;
  fill?: boolean;
  maxLength?: number;
  inputMode?: "numeric";
}) => {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field
          data-invalid={fieldState.invalid}
          className={fill ? "min-h-0 flex-1" : undefined}
        >
          <FieldLabel
            htmlFor={field.name}
            className={hideLabel ? "sr-only" : undefined}
          >
            {label}
          </FieldLabel>
          {multiline ? (
            <Textarea
              {...field}
              id={field.name}
              aria-invalid={fieldState.invalid}
              placeholder={placeholder}
              maxLength={maxLength}
              className={
                fill ? "min-h-28 flex-1 field-sizing-fixed" : "min-h-12"
              }
            />
          ) : (
            <Input
              {...field}
              id={field.name}
              aria-invalid={fieldState.invalid}
              placeholder={placeholder}
              maxLength={maxLength}
              inputMode={inputMode}
            />
          )}
          {fieldState.invalid ? (
            <FieldError errors={[fieldState.error]} />
          ) : null}
        </Field>
      )}
    />
  );
};

const QuantityFields = ({
  title,
  rows,
  removeLabel,
  onAdd,
  onRemove,
  renderName,
  renderQuantity,
}: {
  title: string;
  rows: { id: string }[];
  removeLabel: string;
  onAdd: () => void;
  onRemove: (index: number) => void;
  renderName: (index: number) => ReactNode;
  renderQuantity: (index: number) => ReactNode;
}) => {
  return (
    <Card>
      <CardContent>
        <FieldSet className="gap-4">
          <FieldLegend>
            <h2 className="font-heading text-2xl font-medium">{title}</h2>
          </FieldLegend>
          <FieldGroup className="gap-4">
            {rows.map((row, index) => (
              <div
                key={row.id}
                className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-start"
              >
                {renderName(index)}
                {renderQuantity(index)}
                {rows.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${removeLabel} ${index + 1}`}
                    onClick={() => {
                      onRemove(index);
                    }}
                  >
                    <Trash2 />
                  </Button>
                ) : (
                  <span className="hidden size-9 sm:block" aria-hidden />
                )}
              </div>
            ))}
          </FieldGroup>
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={onAdd}
          >
            <Plus />
            Add
          </Button>
        </FieldSet>
      </CardContent>
    </Card>
  );
};

const Pulse = ({ className }: { className: string }) => {
  return <div className={cn("animate-pulse bg-muted", className)} />;
};

const SkeletonField = ({ labelClassName }: { labelClassName: string }) => {
  return (
    <div className="flex flex-col gap-3">
      <Pulse className={cn("h-3.5", labelClassName)} />
      <Pulse className="h-9 rounded-3xl" />
    </div>
  );
};

const SkeletonHeading = ({ className }: { className: string }) => {
  return <Pulse className={cn("mb-3 h-8 rounded-md", className)} />;
};

const RecipeFormSkeleton = () => {
  return (
    <div className="flex flex-col gap-8" aria-hidden>
      <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <Card className="p-0">
          <Pulse className="aspect-3/2 h-full" />
        </Card>
        <Card>
          <CardContent className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-4">
              <SkeletonField labelClassName="w-10 rounded-md" />
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <Pulse className="h-3.5 w-24 rounded-md" />
                <Pulse className="min-h-28 flex-1 rounded-2xl" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className={overviewLayoutClassName}>
        <Card>
          <CardContent>
            <div className="flex flex-col gap-4">
              <SkeletonHeading className="w-28" />
              <div className="flex flex-col gap-4">
                <SkeletonField labelClassName="w-16 rounded-md" />
                <SkeletonField labelClassName="w-20 rounded-md" />
                <SkeletonField labelClassName="w-24 rounded-md" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="flex flex-col gap-4">
              <SkeletonHeading className="w-36" />
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-start">
                <Pulse className="h-9 rounded-3xl" />
                <Pulse className="h-9 rounded-3xl" />
                <span className="hidden size-9 sm:block" />
              </div>
              <Pulse className="h-9 w-20 rounded-4xl" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <div className="flex flex-col gap-4">
            <SkeletonHeading className="w-40" />
            <div className="flex items-start gap-3">
              <Pulse className="mt-2 size-8 shrink-0 rounded-full" />
              <Pulse className="min-h-12 min-w-0 flex-1 rounded-2xl" />
            </div>
            <Pulse className="h-9 w-20 rounded-4xl" />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Pulse className="h-10 w-32 rounded-4xl" />
      </div>
    </div>
  );
};

export { RecipeForm, RecipeFormSkeleton };
