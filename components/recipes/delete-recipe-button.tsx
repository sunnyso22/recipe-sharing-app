"use client";

import type { AlertDialogRootActions } from "@base-ui/react/alert-dialog";
import { Trash2 } from "lucide-react";
import { useActionState, useRef } from "react";

import {
  deleteRecipeAction,
  type DeleteRecipeState,
} from "@/app/recipes/[id]/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toastActionMessage } from "@/lib/toast-action";

const initialState: DeleteRecipeState = { message: "" };

const DeleteRecipeButton = ({
  recipeId,
  size = "default",
}: {
  recipeId: number;
  size?: "default" | "sm";
}) => {
  const [, formAction, pending] = useActionState(
    (state: DeleteRecipeState, formData: FormData) =>
      toastActionMessage(deleteRecipeAction(state, formData)),
    initialState,
  );
  const dialogActionsRef = useRef<AlertDialogRootActions | null>(null);

  return (
    <AlertDialog actionsRef={dialogActionsRef}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="destructive"
            size={size}
            disabled={pending}
          />
        }
      >
        <Trash2 />
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent
        onBackdropClick={() => {
          if (!pending) {
            dialogActionsRef.current?.close();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2 />
          </AlertDialogMedia>
          <AlertDialogTitle>Delete this recipe?</AlertDialogTitle>
          <AlertDialogDescription>
            This cannot be undone. The recipe and its ingredients and
            instructions will be removed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <form action={formAction} className="contents">
            <input type="hidden" name="recipeId" value={recipeId} />
            <AlertDialogAction
              type="submit"
              variant="destructive"
              className="relative"
              disabled={pending}
            >
              <span className={pending ? "invisible" : undefined}>Delete</span>
              {pending ? (
                <Spinner className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
              ) : null}
            </AlertDialogAction>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export { DeleteRecipeButton };
