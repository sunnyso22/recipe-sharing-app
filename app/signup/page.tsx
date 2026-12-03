import { Suspense } from "react";

import { AuthForm, AuthFormFallback } from "@/components/auth/auth-form";
import { PageMain } from "@/components/page-main";
import { requireSignedOut } from "@/lib/auth/session";

export const metadata = {
  title: "Sign up",
};

const SignupForm = async () => {
  await requireSignedOut("/signup");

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
