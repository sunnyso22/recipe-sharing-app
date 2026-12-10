import { Suspense } from "react";

import { AuthForm, AuthFormFallback } from "@/components/auth/auth-form";
import { PageMain } from "@/components/page-main";
import { requireSignedOut } from "@/lib/auth/session";

export const metadata = {
  title: "Sign in",
};

const LoginForm = async ({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) => {
  const params = await searchParams;
  const returnPath = await requireSignedOut("/login", params);

  return <AuthForm mode="sign-in" redirectTo={returnPath} />;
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
