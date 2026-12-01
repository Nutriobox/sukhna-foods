import React, { useState } from "react";
import { View, Text, StyleSheet, Image } from "react-native";
import { router } from "expo-router";
import { useSession } from "../src/session";
import { Field, Button } from "../src/ui";
import { theme } from "../src/theme";

export default function Login() {
  const { signIn } = useSession();
  const [name, setName] = useState("");

  const onSubmit = async () => {
    if (!name.trim()) return;
    await signIn(name);
    router.replace("/(tabs)/plan");
  };

  return (
    <View style={styles.wrap}>
      <Image source={require("../assets/logo.png")} style={styles.logo} />
      <Text style={styles.title}>Sukhna PMR</Text>
      <Text style={styles.sub}>Enter your operator name to start logging jobs and material requisitions.</Text>
      <Field label="Operator name / ID" value={name} onChangeText={setName} placeholder="e.g. R. Singh" autoCapitalize="words" />
      <Button title="Continue" onPress={onSubmit} disabled={!name.trim()} />
      <Text style={styles.note}>Placeholder sign-in. Replace with Amazon Cognito before production.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 20, justifyContent: "center", backgroundColor: theme.bg },
  logo: { width: 120, height: 120, alignSelf: "center", marginBottom: 16 },
  title: { fontSize: 30, fontWeight: "800", color: theme.brand, marginBottom: 6 },
  sub: { fontSize: 15, color: theme.muted, marginBottom: 24, lineHeight: 21 },
  note: { fontSize: 12, color: theme.muted, marginTop: 16, textAlign: "center" },
});
