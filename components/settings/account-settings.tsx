"use client";

import { usePathname, useRouter } from "next/navigation";

import { AppearanceForm } from "@/components/settings/appearance-form";
import { DeleteAccount } from "@/components/settings/delete-account";
import { PasswordForm } from "@/components/settings/password-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type SettingsTab = "profile" | "appearance" | "password" | "account";

const SettingsTabs = ({
  name,
  email,
  tab,
}: {
  name: string;
  email: string;
  tab: SettingsTab;
}) => {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Tabs
      defaultValue={tab}
      className="w-full max-w-xl"
      onValueChange={(value) => {
        if (typeof value !== "string") {
          return;
        }

        const params = new URLSearchParams(window.location.search);

        if (value === "profile") {
          params.delete("tab");
        } else {
          params.set("tab", value);
        }

        const query = params.toString();
        router.replace(query.length > 0 ? `${pathname}?${query}` : pathname, {
          scroll: false,
        });
      }}
    >
      <TabsList className="w-full">
        <TabsTrigger value="profile">Profile</TabsTrigger>
        <TabsTrigger value="appearance">Appearance</TabsTrigger>
        <TabsTrigger value="password">Password</TabsTrigger>
        <TabsTrigger value="account">Account</TabsTrigger>
      </TabsList>
      <TabsContent value="profile">
        <ProfileForm name={name} email={email} />
      </TabsContent>
      <TabsContent value="appearance">
        <AppearanceForm />
      </TabsContent>
      <TabsContent value="password">
        <PasswordForm />
      </TabsContent>
      <TabsContent value="account">
        <DeleteAccount />
      </TabsContent>
    </Tabs>
  );
};

export { SettingsTabs };
