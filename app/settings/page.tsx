import { Suspense } from "react";

import { PageMain } from "@/components/page-main";
import { SettingsTabs } from "@/components/settings/account-settings";
import { requireSignedInUser } from "@/lib/auth/session";

const settingsTabs = ["profile", "appearance", "password", "account"] as const;

type SettingsTab = (typeof settingsTabs)[number];

const isSettingsTab = (value: string): value is SettingsTab => {
  return settingsTabs.some((tab) => tab === value);
};

const settingsTab = (
  params: Record<string, string | string[] | undefined>,
): SettingsTab => {
  const value = params.tab;

  if (typeof value === "string" && isSettingsTab(value)) {
    return value;
  }

  return "profile";
};

export const metadata = {
  title: "Settings",
};

const SettingsForms = async ({
  searchParams,
}: {
  searchParams: PageProps<"/settings">["searchParams"];
}) => {
  const user = await requireSignedInUser("/settings", searchParams);
  const params = await searchParams;

  return (
    <SettingsTabs
      name={user.name}
      email={user.email}
      tab={settingsTab(params)}
    />
  );
};

const SettingsFallback = () => {
  return (
    <div className="flex w-full max-w-xl flex-col gap-2" aria-hidden>
      <div className="h-9 w-full animate-pulse rounded-full bg-muted" />
      <div className="h-64 animate-pulse rounded-4xl bg-muted" />
    </div>
  );
};

const SettingsPage = ({ searchParams }: PageProps<"/settings">) => {
  return (
    <PageMain>
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-4xl tracking-tight">Settings</h1>
        <p className="text-muted-foreground">
          Update your display name, appearance, password, or delete your
          account.
        </p>
      </div>
      <Suspense fallback={<SettingsFallback />}>
        <SettingsForms searchParams={searchParams} />
      </Suspense>
    </PageMain>
  );
};

export { SettingsForms };
export default SettingsPage;
