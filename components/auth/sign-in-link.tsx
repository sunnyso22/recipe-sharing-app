"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { pathWithQuery, signInPath } from "@/lib/auth/paths";
import { cn } from "@/lib/utils";

const signInButtonClass = cn(
  buttonVariants(),
  "ml-1 min-w-[calc(7ch_+_1.5rem)]",
);

const SignInLink = ({ href }: { href: string }) => {
  return (
    <Link href={href} className={signInButtonClass}>
      Sign in
    </Link>
  );
};

const SignInStandIn = () => {
  return (
    <span
      aria-hidden="true"
      className={cn(signInButtonClass, "animate-pulse")}
    />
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

export { CurrentSignInLink, HeaderSignIn, SignInLink, SignInStandIn };
