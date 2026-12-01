import React, { useCallback, useMemo, useState } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Modal, TextInput, Alert, ScrollView, RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { stockApi } from "../../src/stock";
import { useSession } from "../../src/session";
import { theme } from "../../src/theme";
import { Button } from "../../src/ui";
import { ScannerModal } from "../../src/BarcodeScanner";
import {
  issueLineViews, reorderIssueLines, canPostIssue, DEFAULT_CONFIG, effectiveRules,
  issuableBatches, nextAllowedBatch, isNearExpiry, validateIssueScan,
} from "../../src/stock-core";
import type { StockPmr, BatchCode, ScanEntry, IssueLineView, ValidationConfig } from "../../../shared/stock-types";

const todayIso = () => new Date().toISOString().slice(0, 10);

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));

function ValidationChip({ rules }: { rules: { fifo: boolean; nearExpiry: boolean; days: number } }) {
  const on = rules.fifo || rules.nearExpiry;
  const parts = [rules.fifo ? "FIFO" : null, rules.nearExpiry ? `Expiry −${rules.days}d` : null].filter(Boolean);
  return (
    <View style={[chipStyles.chip, { borderColor: on ? theme.brand : theme.muted, backgroundColor: (on ? theme.brand : theme.muted) + "14" }]}>
      <Text style={[chipStyles.txt, { color: on ? theme.brand : theme.muted }]}>
        {on ? `✓ Validations: ${parts.join(" · ")}` : "⚠︎ Validations OFF"}
      </Text>
    </View>
  );
}
const chipStyles = StyleSheet.create({
  chip: { alignSelf: "flex-start", borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 6 },
  txt: { fontSize: 11, fontWeight: "800" },
});

export default function StockIssue() {
  const { operator } = useSession();
  const [pmrs, setPmrs] = useState<StockPmr[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sel, setSel] = useState<StockPmr | null>(null);
  const [batchMap, setBatchMap] = useState<Record<string, BatchCode[]>>({});
  const [scans, setScans] = useState<ScanEntry[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qtyModal, setQtyModal] = useState<{ materialCode: string; materialName: string; batchCode: string; uom: string; pending: number } | null>(null);
  const [qtyText, setQtyText] = useState("");
  const [posting, setPosting] = useState(false);
  const [result, setResult] = useState<{ challanNo: string } | null>(null);
  const [cfg, setCfg] = useState<ValidationConfig>(DEFAULT_CONFIG);
  const [isAdmin, setIsAdmin] = useState(false);

  const loadPmrs = useCallback(async () => {
    try { setPmrs(await stockApi.getPmrs()); } catch (e) { Alert.alert("Load failed", String((e as Error).message)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  const loadConfig = useCallback(async () => {
    try { const r = await stockApi.getConfig(operator || undefined); setCfg(r.config); setIsAdmin(r.isAdmin); } catch {}
  }, [operator]);
  useFocusEffect(useCallback(() => { void loadConfig(); if (!sel) { setLoading(true); void loadPmrs(); } }, [loadPmrs, loadConfig, sel]));
  const rules = effectiveRules(cfg);

  const selectPmr = async (p: StockPmr) => {
    setSel(p); setScans([]); setResult(null); setExpanded(null); setBatchMap({});
    const codes = [...new Set(p.items.map((i) => i.materialCode))];
    const entries = await Promise.all(codes.map(async (c) => [c, await stockApi.getBatchCodes(c)] as const));
    setBatchMap(Object.fromEntries(entries));
  };

  const views = useMemo<IssueLineView[]>(() => (sel ? reorderIssueLines(issueLineViews(sel.items, scans)) : []), [sel, scans]);
  const canPost = canPostIssue(views);

  const openQty = (materialCode: string, batchCode: string) => {
    if (!sel) return;
    const item = sel.items.find((i) => i.materialCode === materialCode);
    const v = views.find((x) => x.materialCode === materialCode);
    if (!item || !v) return;
    const pending = Math.max(0, v.pendingQty);
    setQtyModal({ materialCode, materialName: item.materialName, batchCode, uom: item.uom, pending });
    setQtyText(pending ? fmt(pending) : "");
  };

  // Run the FIFO / near-expiry validations before letting a lot be issued.
  const tryIssue = (materialCode: string, batch: BatchCode) => {
    const check = validateIssueScan(batch, { all: batchMap[materialCode] || [], materialCode, todayIso: todayIso(), cfg, scans });
    if (!check.ok) { Alert.alert("Blocked by validation", check.reason); return; }
    openQty(materialCode, batch.batchCode);
  };

  // Resolve a scanned code to one of THIS PMR's batch lots, validate, then ask the qty.
  const onScan = (code: string) => {
    const norm = code.trim().toUpperCase();
    for (const [materialCode, list] of Object.entries(batchMap)) {
      const hit = list.find((b) => b.batchCode.toUpperCase() === norm);
      if (hit) { setScannerOpen(false); tryIssue(materialCode, hit); return; }
    }
    Alert.alert("Not for this PMR", `Batch "${code}" is not a stock lot for any pending item on this PMR.`);
  };

  const confirmQty = () => {
    if (!qtyModal) return;
    const qty = parseFloat(qtyText.replace(",", "."));
    if (!isFinite(qty) || qty <= 0) return Alert.alert("Enter a quantity", "Quantity must be greater than 0.");
    setScans((s) => [...s, { materialCode: qtyModal.materialCode, batchCode: qtyModal.batchCode, qty, at: Date.now() }]);
    setQtyModal(null); setQtyText("");
  };

  const onPost = async () => {
    if (!sel || !canPost) return;
    setPosting(true);
    try {
      // group scans into challan lines by batch code
      const byBatch: Record<string, { materialCode: string; materialName: string; batchCode: string; qty: number; uom: string }> = {};
      for (const s of scans) {
        const item = sel.items.find((i) => i.materialCode === s.materialCode)!;
        const k = `${s.materialCode}:${s.batchCode}`;
        byBatch[k] ??= { materialCode: s.materialCode, materialName: item.materialName, batchCode: s.batchCode, qty: 0, uom: item.uom };
        byBatch[k].qty = +(byBatch[k].qty + s.qty).toFixed(3);
      }
      const { challanNo } = await stockApi.post({
        kind: "ISSUE", bomCode: sel.bomCode, batchNo: sel.batchNo, jobName: sel.jobName, pmrNo: sel.pmrNo,
        date: sel.productionDate, lines: Object.values(byBatch) as any, createdBy: operator || "unknown",
      });
      setResult({ challanNo });
      setPmrs((list) => list.filter((p) => !(p.bomCode === sel.bomCode && p.batchNo === sel.batchNo)));
    } catch (e) { Alert.alert("Post failed", String((e as Error).message)); }
    finally { setPosting(false); }
  };

  // ---------- PMR list ----------
  if (!sel) {
    if (loading) return <View style={styles.center}><ActivityIndicator color={theme.brand} /></View>;
    return (
      <SafeAreaView style={styles.wrap} edges={["bottom"]}>
        <FlatList
          data={pmrs}
          keyExtractor={(p) => `${p.bomCode}#${p.batchNo}`}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadPmrs(); }} tintColor={theme.brand} />}
          ListHeaderComponent={
            <View style={styles.listHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.h1}>Pending PMRs · Stock Issue</Text>
                <ValidationChip rules={rules} />
              </View>
              {isAdmin ? (
                <TouchableOpacity style={styles.gear} onPress={() => router.push("/settings")}>
                  <Text style={styles.gearTxt}>⚙︎</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          }
          ListEmptyComponent={<Text style={styles.empty}>No pending PMRs. All issued ✅</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.pmrCard} onPress={() => selectPmr(item)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pmrJob}>{item.bomName}</Text>
                <Text style={styles.pmrMeta}>{item.pmrNo} · Batch {item.batchNo} · {item.items.length} items</Text>
              </View>
              <Text style={styles.chev}>›</Text>
            </TouchableOpacity>
          )}
        />
      </SafeAreaView>
    );
  }

  // ---------- result sticker ----------
  if (result) {
    return (
      <SafeAreaView style={styles.wrap} edges={["bottom"]}>
        <View style={styles.stickerWrap}>
          <View style={styles.sticker}>
            <Text style={styles.stickerTag}>STOCK ISSUE · CHALLAN</Text>
            <Text style={styles.stickerNo}>{result.challanNo}</Text>
            <Text style={styles.stickerJob}>{sel.bomName}</Text>
            <Text style={styles.stickerSub}>{sel.pmrNo} · Batch {sel.batchNo}</Text>
            <View style={styles.stickerLine} />
            {Object.values(scans.reduce((m, s) => { m[s.batchCode] = (m[s.batchCode] || 0) + s.qty; return m; }, {} as Record<string, number>)).length ? null : null}
            {scans.map((s, i) => (
              <Text key={i} style={styles.stickerItem}>{s.batchCode} — {fmt(s.qty)}</Text>
            ))}
          </View>
          <Button title="Issue another PMR" onPress={() => { setSel(null); setResult(null); setLoading(true); void loadPmrs(); }} />
        </View>
      </SafeAreaView>
    );
  }

  // ---------- issue table ----------
  return (
    <SafeAreaView style={styles.wrap} edges={["bottom"]}>
      <View style={styles.selHead}>
        <TouchableOpacity onPress={() => setSel(null)}><Text style={styles.back}>‹ PMRs</Text></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.selJob} numberOfLines={1}>{sel.bomName}</Text>
          <Text style={styles.selMeta}>{sel.pmrNo} · Batch {sel.batchNo}</Text>
        </View>
        <ValidationChip rules={rules} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 120 }}>
        <View style={[styles.tr, styles.thead]}>
          <Text style={[styles.cell, styles.th, styles.cName]}>Item</Text>
          <Text style={[styles.cell, styles.th, styles.cNum]}>PMR</Text>
          <Text style={[styles.cell, styles.th, styles.cNum]}>Scanned</Text>
          <Text style={[styles.cell, styles.th, styles.cNum]}>Pending</Text>
        </View>
        {views.map((v) => {
          const done = v.pendingQty <= 0;
          const over = v.pendingQty < 0;
          const allLots = batchMap[v.materialCode] || [];
          const usable = issuableBatches(allLots, v.materialCode, todayIso(), cfg);
          const blocked = rules.nearExpiry ? allLots.filter((b) => isNearExpiry(b, todayIso(), rules.days)) : [];
          const allowed = nextAllowedBatch(allLots, v.materialCode, todayIso(), cfg, scans);
          const display = [...usable, ...blocked];
          const open = expanded === v.materialCode;
          return (
            <View key={v.materialCode}>
              <TouchableOpacity style={[styles.tr, done && styles.trDone]} onPress={() => setExpanded(open ? null : v.materialCode)}>
                <View style={[styles.cell, styles.cName]}>
                  <Text style={styles.itemName}>{v.materialName}</Text>
                  <Text style={styles.itemMeta}>{usable.length} issuable{blocked.length ? ` · ${blocked.length} blocked` : ""} {open ? "▾" : "▸"}</Text>
                </View>
                <Text style={[styles.cell, styles.cNum]}>{fmt(v.pmrQty)} <Text style={styles.uom}>{v.uom}</Text></Text>
                <Text style={[styles.cell, styles.cNum, { color: v.scannedQty > 0 ? theme.brand : theme.muted }]}>{fmt(v.scannedQty)}</Text>
                <Text style={[styles.cell, styles.cNum, { color: over ? theme.accent : done ? theme.ok : theme.danger, fontWeight: "800" }]}>{fmt(v.pendingQty)}</Text>
              </TouchableOpacity>
              {open ? (
                <View style={styles.batchBox}>
                  {display.length === 0 ? <Text style={styles.noBatch}>No issuable lots{rules.nearExpiry ? ` (all within ${rules.days}-day expiry limit)` : ""}.</Text> : display.map((b) => {
                    const isBlocked = blocked.includes(b);
                    const isLocked = !isBlocked && rules.fifo && !!allowed && b.batchCode !== allowed;
                    const disabled = isBlocked || isLocked;
                    return (
                      <TouchableOpacity key={b.batchCode} style={[styles.batchRow, disabled && { opacity: 0.55 }]} disabled={disabled} onPress={() => tryIssue(v.materialCode, b)}>
                        <View style={{ width: 96 }}>
                          <Text style={[styles.batchCode, isBlocked && { textDecorationLine: "line-through", color: theme.danger }]}>{b.batchCode}</Text>
                          <Text style={styles.batchRecv}>recv {b.receivedAt}</Text>
                        </View>
                        <Text style={styles.batchExp}>exp {b.expiry}</Text>
                        <Text style={styles.batchQty}>{fmt(b.availableQty)} {b.uom}</Text>
                        {isBlocked ? <Text style={[styles.batchTag, { color: theme.danger }]}>⛔ expiry</Text>
                          : isLocked ? <Text style={[styles.batchTag, { color: theme.muted }]}>🔒 FIFO</Text>
                          : <Text style={styles.batchAdd}>+ issue</Text>}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
        <Text style={styles.helper}>Scan a batch code or tap a row to pick from its active batches. Rows reorder as you go — still-pending items stay on top.</Text>
      </ScrollView>

      <View style={styles.bar}>
        <Button title="⌁ Scan" variant="ghost" onPress={() => setScannerOpen(true)} style={{ flex: 1 }} />
        <Button title={posting ? "Posting…" : canPost ? "Post → Challan" : `Pending ${views.filter((v) => v.pendingQty > 0).length}`} onPress={onPost} disabled={!canPost || posting} style={{ flex: 2 }} />
      </View>

      <ScannerModal visible={scannerOpen} title="Scan batch code" onScan={onScan} onClose={() => setScannerOpen(false)} />

      <Modal visible={!!qtyModal} transparent animationType="fade" onRequestClose={() => setQtyModal(null)}>
        <View style={styles.qtyBackdrop}>
          <View style={styles.qtyCard}>
            <Text style={styles.qtyTitle}>{qtyModal?.materialName}</Text>
            <Text style={styles.qtySub}>Batch {qtyModal?.batchCode} · pending {fmt(qtyModal?.pending || 0)} {qtyModal?.uom}</Text>
            <TextInput style={styles.qtyInput} value={qtyText} onChangeText={setQtyText} keyboardType="decimal-pad" autoFocus placeholder="Quantity" placeholderTextColor={theme.muted} onSubmitEditing={confirmQty} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button title="Cancel" variant="ghost" onPress={() => setQtyModal(null)} style={{ flex: 1 }} />
              <Button title="Add scan" onPress={confirmQty} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg },
  h1: { fontSize: 18, fontWeight: "800", color: theme.text },
  listHead: { flexDirection: "row", alignItems: "flex-start", marginBottom: 12 },
  gear: { width: 40, height: 40, borderRadius: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center" },
  gearTxt: { fontSize: 20, color: theme.brand },
  empty: { textAlign: "center", color: theme.muted, marginTop: 48, fontSize: 15 },
  pmrCard: { flexDirection: "row", alignItems: "center", backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 14, marginBottom: 8 },
  pmrJob: { fontSize: 15, fontWeight: "700", color: theme.text },
  pmrMeta: { fontSize: 12, color: theme.muted, marginTop: 3 },
  chev: { fontSize: 24, color: theme.muted },
  selHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border },
  back: { color: theme.brand, fontWeight: "700", fontSize: 15 },
  selJob: { fontSize: 15, fontWeight: "800", color: theme.text },
  selMeta: { fontSize: 12, color: theme.muted, marginTop: 2 },
  tr: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.card },
  thead: { backgroundColor: theme.brand, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  th: { color: "#fff", fontWeight: "700", fontSize: 12 },
  trDone: { backgroundColor: "#f1f8f3" },
  cell: { paddingHorizontal: 8, paddingVertical: 11, fontSize: 13, color: theme.text },
  cName: { flex: 1 }, cNum: { width: 78, textAlign: "right" },
  itemName: { fontSize: 14, fontWeight: "600", color: theme.text }, itemMeta: { fontSize: 11, color: theme.muted, marginTop: 2 },
  uom: { fontSize: 11, color: theme.muted },
  batchBox: { backgroundColor: "#fbfdfb", borderBottomWidth: 1, borderColor: theme.border, paddingHorizontal: 10, paddingVertical: 4 },
  noBatch: { color: theme.danger, fontSize: 12, padding: 8 },
  batchRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderColor: theme.border },
  batchCode: { fontSize: 13, fontWeight: "700", color: theme.text }, batchRecv: { fontSize: 10, color: theme.muted, marginTop: 1 }, batchExp: { fontSize: 12, color: theme.muted, flex: 1 },
  batchQty: { fontSize: 12, color: theme.text }, batchAdd: { fontSize: 12, color: theme.brand, fontWeight: "700", width: 72, textAlign: "right" }, batchTag: { fontSize: 12, fontWeight: "700", width: 72, textAlign: "right" },
  helper: { color: theme.muted, fontSize: 12, marginTop: 14, lineHeight: 18 },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, padding: 12, backgroundColor: theme.card, borderTopWidth: 1, borderColor: theme.border },
  qtyBackdrop: { flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 28 },
  qtyCard: { backgroundColor: theme.card, borderRadius: 16, padding: 18 },
  qtyTitle: { fontSize: 17, fontWeight: "800", color: theme.text }, qtySub: { fontSize: 13, color: theme.muted, marginTop: 3, marginBottom: 12 },
  qtyInput: { backgroundColor: "#fff", borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 18, color: theme.text, marginBottom: 14 },
  stickerWrap: { padding: 20, gap: 18 },
  sticker: { backgroundColor: theme.card, borderWidth: 2, borderColor: theme.brand, borderRadius: 16, padding: 20, alignItems: "center" },
  stickerTag: { fontSize: 11, fontWeight: "800", color: theme.brand, letterSpacing: 1 },
  stickerNo: { fontSize: 30, fontWeight: "900", color: theme.text, marginVertical: 6 },
  stickerJob: { fontSize: 15, fontWeight: "700", color: theme.text, textAlign: "center" },
  stickerSub: { fontSize: 13, color: theme.muted, marginTop: 2 },
  stickerLine: { height: 1, alignSelf: "stretch", backgroundColor: theme.border, marginVertical: 12 },
  stickerItem: { fontSize: 13, color: theme.text, marginTop: 2 },
});
