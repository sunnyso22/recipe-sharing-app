"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { pathWithQuery, signInPath } from "@/lib/auth/paths";
import { cn } from "@/lib/utils";

const SignInLink = ({ href = "/login" }: { href?: string }) => {
  return (
    <Link href={href} className={cn(buttonVariants(), "ml-1")}>
      Sign in
    </Link>
  );
};

const useSignInHref = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return signInPath(pathWithQuery(pathname, searchParams.toString()));
};

const CurrentSignInLink = () => {
  return <SignInLink href={useSignInHref()} />;
};

const HeaderSignIn = ({ account }: { account: ReactNode }) => {
  const href = useSignInHref();

  return (
    <Suspense fallback={<SignInLink href={href} />}>
      {account}
    </Suspense>
  );
};

export { CurrentSignInLink, HeaderSignIn, SignInLink };
