"use client";

import { Bookmark, BookOpen, ChevronDown, LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { signOutAction } from "@/app/login/actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { returnPathFor } from "@/lib/auth/policy";
import { initialsFromName } from "@/lib/names";
import { cookbookPath } from "@/lib/recipes/pagination";
import { cn } from "@/lib/utils";

const UserMenu = ({ name, userId }: { name: string; userId: string }) => {
  const from = returnPathFor(usePathname(), useSearchParams());

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "ml-1 h-auto gap-2 px-1.5 py-1",
        )}
      >
        <Avatar>
          <AvatarFallback className="bg-primary text-xs font-medium text-primary-foreground">
            {initialsFromName(name)}
          </AvatarFallback>
        </Avatar>
        <span className="max-w-28 truncate sm:max-w-40">{name}</span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-56">
        <DropdownMenuItem render={<Link href={cookbookPath(userId)} />}>
          <BookOpen />
          Cookbook
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/bookmarks" />}>
          <Bookmark />
          Bookmarks
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/settings" />}>
          <Settings />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <input type="hidden" name="from" value={from} />
          <DropdownMenuItem
            variant="destructive"
            className="w-full"
            nativeButton
            render={<button type="submit" />}
          >
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export { UserMenu };
