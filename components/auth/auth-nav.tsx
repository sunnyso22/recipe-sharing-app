import { CurrentSignInLink } from "@/components/auth/sign-in-link";
import { UserMenu } from "@/components/auth/user-menu";
import { getSignedInUser } from "@/lib/auth/session";

const HeaderAccount = async () => {
  const user = await getSignedInUser();

  if (!user) {
    return <CurrentSignInLink />;
  }

  return <UserMenu name={user.name} userId={user.id} />;
};

export { HeaderAccount };
