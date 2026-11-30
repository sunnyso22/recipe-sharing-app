"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { signInPath } from "@/lib/auth/paths";
import { cn } from "@/lib/utils";

const SignInLink = ({ href = "/login" }: { href?: string }) => {
  return (
    <Link href={href} className={cn(buttonVariants(), "ml-1")}>
      Sign in
    </Link>
  );
};

const CurrentSignInLink = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const here = query.length > 0 ? `${pathname}?${query}` : pathname;

  return <SignInLink href={signInPath(here)} />;
};

export { CurrentSignInLink, SignInLink };
