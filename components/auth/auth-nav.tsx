import { headers } from "next/headers";
import Link from "next/link";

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

const AuthNav = async () => {
  const user = await getAuthUser();

  if (!user) {
    const headerStore = await headers();
    const path = headerStore.get(browserPathHeader) ?? "/";

    return <SignInLink href={signInPath(path)} />;
  }

  return <UserMenu name={user.name} />;
};

export { AuthNav, SignInLink };
