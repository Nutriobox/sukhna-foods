import React, { useCallback, useMemo, useState } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, TextInput, Alert, RefreshControl, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { stockApi } from "../../src/stock";
import { useSession } from "../../src/session";
import { theme } from "../../src/theme";
import { Button } from "../../src/ui";
import { ScannerModal } from "../../src/BarcodeScanner";
import { wipVariance } from "../../src/stock-core";
import type { WipBatch } from "../../../shared/stock-types";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));

export default function Wip() {
  const { operator } = useSession();
  const [batches, setBatches] = useState<WipBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sel, setSel] = useState<WipBatch | null>(null);
  const [punchText, setPunchText] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanned, setScanned] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [result, setResult] = useState<{ challanNo: string; punched: number } | null>(null);

  const load = useCallback(async () => {
    try { setBatches(await stockApi.getWipBatches()); } catch (e) { Alert.alert("Load failed", String((e as Error).message)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { if (!sel) { setLoading(true); void load(); } }, [load, sel]));

  const select = (b: WipBatch) => { setSel(b); setPunchText(fmt(b.idealWipQty)); setScanned(null); setResult(null); };

  const punched = useMemo(() => { const v = parseFloat(punchText.replace(",", ".")); return isFinite(v) ? v : 0; }, [punchText]);
  const variance = sel ? wipVariance(sel.idealWipQty, punched) : 0;

  const onScan = (code: string) => {
    if (!sel) return;
    setScannerOpen(false);
    if (code.trim().toUpperCase() === sel.batchCode.toUpperCase()) setScanned(sel.batchCode);
    else Alert.alert("Different batch", `Scanned "${code}" but this batch's code is ${sel.batchCode}.`);
  };

  const onPost = async () => {
    if (!sel) return;
    if (punched <= 0) return Alert.alert("Enter WIP qty", "Punched quantity must be greater than 0.");
    setPosting(true);
    try {
      const { challanNo } = await stockApi.post({
        kind: "WIP", bomCode: sel.bomCode, batchNo: sel.batchNo, jobName: sel.jobName,
        date: sel.productionDate, idealWipQty: sel.idealWipQty, punchedQty: punched,
        lines: [{ batchCode: sel.batchCode, qty: punched, uom: sel.uom }] as any, createdBy: operator || "unknown",
      });
      setResult({ challanNo, punched });
      setBatches((list) => list.filter((b) => !(b.bomCode === sel.bomCode && b.batchNo === sel.batchNo)));
    } catch (e) { Alert.alert("Post failed", String((e as Error).message)); }
    finally { setPosting(false); }
  };

  // ---- list ----
  if (!sel) {
    if (loading) return <View style={styles.center}><ActivityIndicator color={theme.brand} /></View>;
    return (
      <SafeAreaView style={styles.wrap} edges={["bottom"]}>
        <FlatList
          data={batches}
          keyExtractor={(b) => `${b.bomCode}#${b.batchNo}`}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={theme.brand} />}
          ListHeaderComponent={<Text style={styles.h1}>WIP punch · Job / Batch</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No batches awaiting a WIP punch ✅</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} onPress={() => select(item)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.job}>{item.bomName}</Text>
                <Text style={styles.meta}>Batch {item.batchNo} · {item.batchCode} · ideal {fmt(item.idealWipQty)} {item.uom}</Text>
              </View>
              <Text style={styles.chev}>›</Text>
            </TouchableOpacity>
          )}
        />
      </SafeAreaView>
    );
  }

  // ---- result sticker ----
  if (result) {
    const v = wipVariance(sel.idealWipQty, result.punched);
    return (
      <SafeAreaView style={styles.wrap} edges={["bottom"]}>
        <View style={styles.stickerWrap}>
          <View style={styles.sticker}>
            <Text style={styles.stickerTag}>WIP ENTRY · CHALLAN</Text>
            <Text style={styles.stickerNo}>{result.challanNo}</Text>
            <Text style={styles.stickerJob}>{sel.bomName}</Text>
            <Text style={styles.stickerSub}>Batch {sel.batchNo} · {sel.batchCode}</Text>
            <View style={styles.stickerLine} />
            <Text style={styles.stickerItem}>Ideal {fmt(sel.idealWipQty)} {sel.uom} · Punched {fmt(result.punched)} {sel.uom}</Text>
            <Text style={[styles.stickerItem, { color: v < 0 ? theme.danger : v > 0 ? theme.accent : theme.ok, fontWeight: "800" }]}>
              {v === 0 ? "On target" : v < 0 ? `${fmt(v)} pending` : `+${fmt(v)} excess`}
            </Text>
          </View>
          <Button title="Punch another batch" onPress={() => { setSel(null); setResult(null); setLoading(true); void load(); }} />
        </View>
      </SafeAreaView>
    );
  }

  // ---- punch detail ----
  return (
    <SafeAreaView style={styles.wrap} edges={["bottom"]}>
      <View style={styles.selHead}>
        <TouchableOpacity onPress={() => setSel(null)}><Text style={styles.back}>‹ Batches</Text></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.selJob} numberOfLines={1}>{sel.bomName}</Text>
          <Text style={styles.selMeta}>Batch {sel.batchNo} · {sel.batchCode}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 120 }}>
        <View style={styles.statRow}>
          <View style={styles.stat}><Text style={styles.statLabel}>Ideal WIP</Text><Text style={styles.statVal}>{fmt(sel.idealWipQty)}</Text><Text style={styles.statUom}>{sel.uom}</Text></View>
          <View style={styles.stat}><Text style={styles.statLabel}>Punched</Text><Text style={[styles.statVal, { color: theme.brand }]}>{fmt(punched)}</Text><Text style={styles.statUom}>{sel.uom}</Text></View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>{variance < 0 ? "Pending" : variance > 0 ? "Excess" : "Variance"}</Text>
            <Text style={[styles.statVal, { color: variance < 0 ? theme.danger : variance > 0 ? theme.accent : theme.ok }]}>{variance > 0 ? "+" : ""}{fmt(variance)}</Text>
            <Text style={styles.statUom}>{sel.uom}</Text>
          </View>
        </View>

        <Text style={styles.label}>Punch WIP quantity</Text>
        <TextInput style={styles.input} value={punchText} onChangeText={setPunchText} keyboardType="decimal-pad" placeholder="WIP qty produced" placeholderTextColor={theme.muted} selectTextOnFocus />
        <Text style={styles.hint}>Ideal is pre-filled. −ve pending means short of ideal; +ve means excess output.</Text>

        <TouchableOpacity style={[styles.scanConfirm, scanned && styles.scanOk]} onPress={() => setScannerOpen(true)}>
          <Text style={[styles.scanConfirmTxt, scanned && { color: theme.ok }]}>{scanned ? `✓ Batch ${scanned} confirmed` : "⌁ Scan batch code to confirm (optional)"}</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.bar}>
        <Button title={posting ? "Posting…" : "Post → Challan"} onPress={onPost} disabled={posting} style={{ flex: 1 }} />
      </View>

      <ScannerModal visible={scannerOpen} title={`Scan ${sel.batchCode}`} onScan={onScan} onClose={() => setScannerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg },
  h1: { fontSize: 18, fontWeight: "800", color: theme.text, marginBottom: 12 },
  empty: { textAlign: "center", color: theme.muted, marginTop: 48, fontSize: 15 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 14, marginBottom: 8 },
  job: { fontSize: 15, fontWeight: "700", color: theme.text }, meta: { fontSize: 12, color: theme.muted, marginTop: 3 },
  chev: { fontSize: 24, color: theme.muted },
  selHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border },
  back: { color: theme.brand, fontWeight: "700", fontSize: 15 },
  selJob: { fontSize: 15, fontWeight: "800", color: theme.text }, selMeta: { fontSize: 12, color: theme.muted, marginTop: 2 },
  statRow: { flexDirection: "row", gap: 10, marginBottom: 20 },
  stat: { flex: 1, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 14, padding: 14, alignItems: "center" },
  statLabel: { fontSize: 12, color: theme.muted, fontWeight: "600" }, statVal: { fontSize: 26, fontWeight: "900", color: theme.text, marginTop: 4 }, statUom: { fontSize: 11, color: theme.muted },
  label: { fontSize: 13, fontWeight: "700", color: theme.muted, marginBottom: 8 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: theme.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 16, fontSize: 22, fontWeight: "700", color: theme.text },
  hint: { fontSize: 12, color: theme.muted, marginTop: 8, lineHeight: 18 },
  scanConfirm: { marginTop: 20, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.brand, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  scanOk: { borderStyle: "solid", borderColor: theme.ok, backgroundColor: "#f1f8f3" },
  scanConfirmTxt: { color: theme.brand, fontWeight: "700", fontSize: 14 },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, padding: 12, backgroundColor: theme.card, borderTopWidth: 1, borderColor: theme.border },
  stickerWrap: { padding: 20, gap: 18 },
  sticker: { backgroundColor: theme.card, borderWidth: 2, borderColor: theme.brand, borderRadius: 16, padding: 20, alignItems: "center" },
  stickerTag: { fontSize: 11, fontWeight: "800", color: theme.brand, letterSpacing: 1 },
  stickerNo: { fontSize: 30, fontWeight: "900", color: theme.text, marginVertical: 6 },
  stickerJob: { fontSize: 15, fontWeight: "700", color: theme.text, textAlign: "center" },
  stickerSub: { fontSize: 13, color: theme.muted, marginTop: 2 },
  stickerLine: { height: 1, alignSelf: "stretch", backgroundColor: theme.border, marginVertical: 12 },
  stickerItem: { fontSize: 13, color: theme.text, marginTop: 2 },
});
