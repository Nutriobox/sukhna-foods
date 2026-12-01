import React from "react";
import { Tabs } from "expo-router";
import { Text } from "react-native";
import { theme } from "../../src/theme";

function Icon({ label, color }: { label: string; color: string }) {
  return <Text style={{ fontSize: 18, color }}>{label}</Text>;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.brand },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "700" },
        tabBarActiveTintColor: theme.brand,
        tabBarInactiveTintColor: theme.muted,
        tabBarLabelStyle: { fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="plan"
        options={{ title: "Plan Production", tabBarLabel: "Plan", tabBarIcon: ({ color }) => <Icon label="🗓️" color={color} /> }}
      />
      <Tabs.Screen
        name="submitted"
        options={{ title: "Submitted", tabBarIcon: ({ color }) => <Icon label="📋" color={color} /> }}
      />
      <Tabs.Screen
        name="stock-issue"
        options={{ title: "Stock Issue", tabBarLabel: "Issue", tabBarIcon: ({ color }) => <Icon label="📦" color={color} /> }}
      />
      <Tabs.Screen
        name="wip"
        options={{ title: "WIP Punch", tabBarLabel: "WIP", tabBarIcon: ({ color }) => <Icon label="🏭" color={color} /> }}
      />
      <Tabs.Screen
        name="stock-report"
        options={{ title: "Stock Report", tabBarLabel: "Report", tabBarIcon: ({ color }) => <Icon label="📊" color={color} /> }}
      />
    </Tabs>
  );
}
