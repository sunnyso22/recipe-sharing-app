import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthForm, AuthFormFallback } from "@/components/auth/auth-form";
import { PageMain } from "@/components/page-main";
import { confirmedSignInMessage, safeNextPath } from "@/lib/auth/paths";
import { getAuthUser } from "@/lib/auth/session";

export const metadata = {
  title: "Sign in",
};

const confirmMessage =
  "That confirmation link is invalid or expired. Try signing in, or create the account again.";

const LoginForm = async ({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) => {
  const params = await searchParams;
  const user = await getAuthUser();

  if (user) {
    const requested = params.next;
    const returnPath =
      typeof requested === "string"
        ? requested
        : Array.isArray(requested)
          ? (requested.find((value) => typeof value === "string") ?? null)
          : null;
    redirect(safeNextPath(returnPath));
  }

  const confirmed = params.confirmed === "1";
  const notice = confirmed
    ? confirmedSignInMessage
    : params.error === "confirm"
      ? confirmMessage
      : undefined;
  const redirectTo =
    typeof params.next === "string" ? safeNextPath(params.next) : undefined;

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
