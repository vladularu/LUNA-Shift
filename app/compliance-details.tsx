import { router, Stack } from "expo-router";
import { ComplianceDetailsScreen } from "@/features/analysis/compliance-details-screen";
import { GlassIconButton } from "@/ui/glass-icon-button";

export default function ComplianceDetailsRoute() {
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <GlassIconButton
              label="Dienstplan-Check-Einstellungen öffnen"
              iconName="options-outline"
              iconSize={19}
              onPress={() => router.push("/check-settings")}
            />
          ),
        }}
      />
      <ComplianceDetailsScreen />
    </>
  );
}
