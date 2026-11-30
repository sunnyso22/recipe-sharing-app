import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthForm, AuthFormFallback } from "@/components/auth/auth-form";
import { PageMain } from "@/components/page-main";
import { signedInDestination } from "@/lib/auth/paths";
import { getAuthUser } from "@/lib/auth/session";

export const metadata = {
  title: "Sign up",
};

const SignupForm = async () => {
  if (await getAuthUser()) {
    redirect(signedInDestination("/signup", null));
  }

  return <AuthForm mode="sign-up" />;
};

const SignupPage = () => {
  return (
    <PageMain className="items-center justify-center">
      <Suspense fallback={<AuthFormFallback />}>
        <SignupForm />
      </Suspense>
    </PageMain>
  );
};

export { SignupForm };
export default SignupPage;
