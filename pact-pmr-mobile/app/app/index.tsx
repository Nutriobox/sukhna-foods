import React from "react";
import { Redirect } from "expo-router";
import { View, ActivityIndicator } from "react-native";
import { useSession } from "../src/session";
import { theme } from "../src/theme";

export default function Index() {
  const { operator, ready } = useSession();
  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: theme.bg }}>
        <ActivityIndicator color={theme.brand} />
      </View>
    );
  }
  return <Redirect href={operator ? "/(tabs)/plan" : "/login"} />;
}
