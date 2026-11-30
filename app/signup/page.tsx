import { redirect } from "next/navigation";

import { AuthForm } from "@/components/auth/auth-form";
import { PageMain } from "@/components/page-main";
import { getAuthUser } from "@/lib/auth/session";

export const metadata = {
  title: "Sign up",
};

const SignupForm = async () => {
  if (await getAuthUser()) {
    redirect("/");
  }

  return (
    <PageMain className="items-center justify-center">
      <AuthForm mode="sign-up" />
    </PageMain>
  );
};

const SignupPage = () => {
  return <SignupForm />;
};

export { SignupForm };
export default SignupPage;
