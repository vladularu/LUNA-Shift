import { BackFooterLayout } from "@/ui/back-footer-layout";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  SharingInviteScreen,
  parseSharingInviteToken,
} from "@/features/sharing/sharing-invite-screen";
import { SharingUnavailableScreen } from "@/features/sharing/sharing-ui-elements";
import { useSharingUiController } from "@/features/sharing/sharing-ui-provider";
import { usePalette } from "@/theme/palette";
import { TYPOGRAPHY } from "@/theme/typography";
export default function SharingInviteRoute() {
  const palette = usePalette();
  const controller = useSharingUiController();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  return (
    <>
      <Stack.Screen
        options={{
          title: "Einladung",
          headerShown: true,
          headerStyle: { backgroundColor: palette.groupedBackground },
          headerTintColor: palette.text,
          headerTitleStyle: { color: palette.text, ...TYPOGRAPHY.screenTitle },
          contentStyle: { backgroundColor: palette.groupedBackground },
        }}
      />
      <BackFooterLayout
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/");
        }}
      >
        {(bottomPadding) =>
          controller ? (
            <SharingInviteScreen
              key={parseSharingInviteToken(params.token) ?? "invalid"}
              bottomPadding={bottomPadding}
              controller={controller}
              token={params.token}
            />
          ) : (
            <SharingUnavailableScreen bottomPadding={bottomPadding} />
          )
        }
      </BackFooterLayout>
    </>
  );
}
