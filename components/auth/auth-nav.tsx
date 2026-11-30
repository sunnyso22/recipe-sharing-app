import { CurrentSignInLink } from "@/components/auth/sign-in-link";
import { UserMenu } from "@/components/auth/user-menu";
import { getAuthUser } from "@/lib/auth/session";

const HeaderAccount = async () => {
  const user = await getAuthUser();

  if (!user) {
    return <CurrentSignInLink />;
  }

  return <UserMenu name={user.name} />;
};

export { HeaderAccount };
