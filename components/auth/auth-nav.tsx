import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { UserMenu } from "@/components/auth/user-menu";
import { buttonVariants } from "@/components/ui/button";
import { browserPathHeader, signInPath } from "@/lib/auth/paths";
import { getAuthUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

const SignInLink = ({ href = "/login" }: { href?: string }) => {
  return (
    <Link href={href} className={cn(buttonVariants(), "ml-1")}>
      Sign in
    </Link>
  );
};

const AuthNav = async ({ href }: { href: string }) => {
  const user = await getAuthUser();

  if (!user) {
    return <SignInLink href={href} />;
  }

  return <UserMenu name={user.name} />;
};

const HeaderAccount = async () => {
  const headerStore = await headers();
  const returnPath = headerStore.get(browserPathHeader) ?? "/";
  const href = signInPath(returnPath);

  return (
    <Suspense fallback={<SignInLink href={href} />}>
      <AuthNav href={href} />
    </Suspense>
  );
};

export { AuthNav, HeaderAccount, SignInLink };
