import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { stockApi } from "../src/stock";
import { useSession } from "../src/session";
import { theme } from "../src/theme";
import { Button } from "../src/ui";
import { DEFAULT_CONFIG } from "../src/stock-core";
import type { ValidationConfig } from "../../shared/stock-types";

function Row({ label, hint, value, onValueChange, disabled }: { label: string; hint: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={[styles.row, disabled && { opacity: 0.45 }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} disabled={disabled} trackColor={{ true: theme.brand }} thumbColor="#fff" />
    </View>
  );
}

export default function Settings() {
  const { operator } = useSession();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [admins, setAdmins] = useState<string[]>([]);
  const [cfg, setCfg] = useState<ValidationConfig>(DEFAULT_CONFIG);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await stockApi.getConfig(operator || undefined);
      setCfg(r.config); setIsAdmin(r.isAdmin); setAdmins(r.admins || []);
    } catch (e) { Alert.alert("Load failed", String((e as Error).message)); }
    finally { setLoading(false); }
  }, [operator]);
  useEffect(() => { void load(); }, [load]);

  const patch = (p: Partial<ValidationConfig>) => { setCfg((c) => ({ ...c, ...p })); setDirty(true); };

  const save = async () => {
    setSaving(true);
    try {
      const r = await stockApi.setConfig(operator || "", cfg);
      if (!r.ok) return Alert.alert("Not saved", r.error || "Could not save.");
      if (r.config) setCfg(r.config);
      setDirty(false);
      Alert.alert("Saved", "Validation rules updated.");
    } catch (e) { Alert.alert("Save failed", String((e as Error).message)); }
    finally { setSaving(false); }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={theme.brand} /></View>;

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.wrap} edges={["bottom"]}>
        <View style={styles.center}>
          <Text style={styles.noAccessTitle}>Restricted</Text>
          <Text style={styles.noAccessTxt}>Validation settings are available to authorised users only.{operator ? `\nSigned in as "${operator}".` : ""}</Text>
          <Button title="Go back" variant="ghost" onPress={() => router.back()} style={{ marginTop: 16, paddingHorizontal: 28 }} />
        </View>
      </SafeAreaView>
    );
  }

  const masterOff = !cfg.masterOn;
  return (
    <SafeAreaView style={styles.wrap} edges={["bottom"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110 }}>
        <Text style={styles.section}>Stock Issue validations</Text>
        <View style={styles.card}>
          <Row label="Validations master switch" hint="Turn all rules below on or off at once." value={cfg.masterOn} onValueChange={(v) => patch({ masterOn: v })} />
          <View style={styles.sep} />
          <Row label="Enforce FIFO" hint="Issue the oldest-received lot first; block out-of-order scans." value={cfg.enforceFifo} onValueChange={(v) => patch({ enforceFifo: v })} disabled={masterOff} />
          <View style={styles.sep} />
          <Row label="Block near-expiry stock" hint="Refuse to register a lot that is close to its expiry date." value={cfg.blockNearExpiry} onValueChange={(v) => patch({ blockNearExpiry: v })} disabled={masterOff} />

          <View style={[styles.daysRow, (masterOff || !cfg.blockNearExpiry) && { opacity: 0.45 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Expiry safety margin</Text>
              <Text style={styles.rowHint}>A lot needs at least this many days of shelf life to be issued.</Text>
            </View>
            <View style={styles.stepper}>
              <TouchableOpacity disabled={masterOff || !cfg.blockNearExpiry || cfg.nearExpiryDays <= 0} onPress={() => patch({ nearExpiryDays: Math.max(0, cfg.nearExpiryDays - 1) })}><Text style={styles.stepBtn}>−</Text></TouchableOpacity>
              <Text style={styles.daysVal}>{cfg.nearExpiryDays}d</Text>
              <TouchableOpacity disabled={masterOff || !cfg.blockNearExpiry} onPress={() => patch({ nearExpiryDays: cfg.nearExpiryDays + 1 })}><Text style={styles.stepBtn}>+</Text></TouchableOpacity>
            </View>
          </View>
        </View>

        {masterOff ? <Text style={styles.warn}>⚠︎ Master switch is OFF — no validations are enforced. Operators can issue any lot in any order.</Text> : null}

        <Text style={styles.section}>Authorised users</Text>
        <View style={styles.card}>
          {admins.length === 0 ? <Text style={styles.rowHint}>No admins configured.</Text> : admins.map((a) => (
            <View key={a} style={styles.adminRow}>
              <Text style={styles.adminName}>{a}</Text>
              {operator && a.toLowerCase() === operator.toLowerCase() ? <Text style={styles.youTag}>you</Text> : null}
            </View>
          ))}
          <Text style={styles.adminNote}>Only these operators can see and change validations. Managed in the backend (admin list).</Text>
        </View>
      </ScrollView>

      <View style={styles.bar}>
        <Button title="Back" variant="ghost" onPress={() => router.back()} style={{ flex: 1 }} />
        <Button title={saving ? "Saving…" : dirty ? "Save changes" : "Saved"} onPress={save} disabled={saving || !dirty} style={{ flex: 2 }} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: theme.bg },
  noAccessTitle: { fontSize: 20, fontWeight: "800", color: theme.text },
  noAccessTxt: { fontSize: 14, color: theme.muted, textAlign: "center", marginTop: 8, lineHeight: 20 },
  section: { fontSize: 13, fontWeight: "800", color: theme.muted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 18, marginBottom: 8 },
  card: { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 14, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  rowLabel: { fontSize: 15, fontWeight: "700", color: theme.text },
  rowHint: { fontSize: 12, color: theme.muted, marginTop: 3, lineHeight: 17 },
  sep: { height: 1, backgroundColor: theme.border },
  daysRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, borderTopWidth: 1, borderColor: theme.border },
  stepper: { flexDirection: "row", alignItems: "center", gap: 14 },
  stepBtn: { fontSize: 24, color: theme.brand, fontWeight: "800", paddingHorizontal: 6 },
  daysVal: { fontSize: 16, fontWeight: "800", color: theme.text, minWidth: 34, textAlign: "center" },
  warn: { color: theme.danger, fontSize: 12, marginTop: 10, lineHeight: 18, fontWeight: "600" },
  adminRow: { flexDirection: "row", alignItems: "center", paddingVertical: 11, borderBottomWidth: 1, borderColor: theme.border },
  adminName: { fontSize: 15, fontWeight: "600", color: theme.text, flex: 1 },
  youTag: { fontSize: 11, fontWeight: "800", color: theme.brand, backgroundColor: theme.brand + "18", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  adminNote: { fontSize: 12, color: theme.muted, marginTop: 10, marginBottom: 4, lineHeight: 17 },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, padding: 12, backgroundColor: theme.card, borderTopWidth: 1, borderColor: theme.border },
});
