import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthForm, AuthFormFallback } from "@/components/auth/auth-form";
import { PageMain } from "@/components/page-main";
import {
  confirmedSignInMessage,
  safeNextPath,
  signedInDestination,
} from "@/lib/auth/paths";
import { getAuthUser } from "@/lib/auth/session";

export const metadata = {
  title: "Sign in",
};

const confirmMessage =
  "That confirmation link is invalid or expired. Try signing in, or create the account again.";

const firstQueryValue = (value: string | string[] | undefined) => {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.find((item) => typeof item === "string") ?? null;
  }

  return null;
};

const LoginForm = async ({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) => {
  const params = await searchParams;
  const user = await getAuthUser();

  const requested = firstQueryValue(params.next);

  if (user) {
    redirect(signedInDestination("/login", requested));
  }

  const confirmed = params.confirmed === "1";
  const notice = confirmed
    ? confirmedSignInMessage
    : params.error === "confirm"
      ? confirmMessage
      : undefined;
  const redirectTo =
    requested === null ? undefined : safeNextPath(requested);

  return (
    <AuthForm
      mode="sign-in"
      notice={notice}
      noticeStatus={confirmed ? "success" : "error"}
      redirectTo={redirectTo}
    />
  );
};

const LoginPage = ({ searchParams }: PageProps<"/login">) => {
  return (
    <PageMain className="items-center justify-center">
      <Suspense fallback={<AuthFormFallback />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </PageMain>
  );
};

export { LoginForm };
export default LoginPage;
