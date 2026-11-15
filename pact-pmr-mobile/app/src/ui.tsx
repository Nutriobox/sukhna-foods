// Tiny shared UI kit so screens stay readable.
import React from "react";
import { Text, TextInput, TouchableOpacity, View, StyleSheet, ViewStyle } from "react-native";
import { theme } from "./theme";

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numeric" | "decimal-pad";
  autoCapitalize?: "none" | "characters" | "words" | "sentences";
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        keyboardType={keyboardType || "default"}
        autoCapitalize={autoCapitalize || "sentences"}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "ghost" | "danger";
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = variant === "primary" ? theme.brand : variant === "danger" ? theme.danger : "transparent";
  const color = variant === "ghost" ? theme.brand : "#fff";
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.5 : 1, borderWidth: variant === "ghost" ? 1 : 0, borderColor: theme.brand },
        style,
      ]}
    >
      <Text style={[styles.btnText, { color }]}>{title}</Text>
    </TouchableOpacity>
  );
}

export function Badge({ status }: { status: string }) {
  const map: Record<string, string> = {
    synced: theme.ok,
    queued: theme.accent,
    error: theme.danger,
    draft: theme.muted,
  };
  return (
    <View style={[styles.badge, { backgroundColor: (map[status] || theme.muted) + "22", borderColor: map[status] || theme.muted }]}>
      <Text style={{ color: map[status] || theme.muted, fontSize: 11, fontWeight: "700" }}>{status.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: "600", color: theme.muted, marginBottom: 6 },
  input: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: theme.text,
  },
  btn: { borderRadius: 10, paddingVertical: 14, alignItems: "center", marginTop: 6 },
  btnText: { fontSize: 16, fontWeight: "700" },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1, alignSelf: "flex-start" },
});
