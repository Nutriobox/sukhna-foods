import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Modal, FlatList, ActivityIndicator, Alert, AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { api } from "../../src/api";
import { useSession } from "../../src/session";
import { Button } from "../../src/ui";
import { theme } from "../../src/theme";
import { expandSecondaryRows, rowFromBom, toDefault, fmtQty, batchCount, pmrCount } from "../../src/preview";
import { buildVouchers, dedupeKey } from "../../src/voucher";
import { CalendarModal } from "../../src/CalendarModal";
import type { Bom, JobRow } from "../../src/types";

function addDays(iso: string, d: number) { const dt = new Date(iso + "T00:00:00"); dt.setDate(dt.getDate() + d); return dt.toISOString().slice(0, 10); }
const tomorrow = () => addDays(new Date().toISOString().slice(0, 10), 1);

// L1 unit (what PACT stores and the feed reports) on top; the default-unit view underneath.
function UomCell({ qty, uom, defUom, name, per }: { qty: number; uom: string; defUom?: string; name: string; per?: number }) {
  const d = qty ? toDefault(qty, uom, defUom, name, per) : null;
  return (
    <View style={[styles.cell, styles.cUom]}>
      <Text style={styles.uomL1}>{uom}</Text>
      {d ? <Text style={styles.uomDef}>{fmtQty(d.qty)} {d.uom}</Text> : null}
    </View>
  );
}

// A number box that keeps what the user is typing (e.g. "1." on the way to "1.5") and only reports the value
// when they finish (blur / done). Shows `value` again whenever it changes from outside.
function NumInput({ value, onCommit, style }: { value: number; onCommit: (v: number) => void; style?: object }) {
  const [txt, setTxt] = useState(fmtQty(value));
  useEffect(() => { setTxt(fmtQty(value)); }, [value]);
  const commit = () => { const v = parseFloat(txt.replace(",", ".")); if (isFinite(v) && v > 0) onCommit(v); else setTxt(fmtQty(value)); };
  return <TextInput style={style} keyboardType="decimal-pad" value={txt} onChangeText={setTxt} onEndEditing={commit} onBlur={commit} onSubmitEditing={commit} selectTextOnFocus />;
}

export default function Plan() {
  const { operator } = useSession();
  const [date, setDate] = useState(tomorrow());
  const [boms, setBoms] = useState<Bom[]>([]);
  const [rows, setRows] = useState<JobRow[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: number; jobs: number; pmrs: number } | null>(null);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);   // status text while a PACT sync runs

  const bomsByCode = useMemo(() => Object.fromEntries(boms.map((b) => [b.bomCode, b])), [boms]);
  const displayRows = useMemo(() => expandSecondaryRows(rows, bomsByCode), [rows, bomsByCode]);

  const loadBoms = useCallback(async () => {
    setLoading(true); setError(null);
    try { const f = await api.getBomFeed(); setBoms(f.boms); setSyncedAt(f.syncedAt); return f; }
    catch (e) { setError(String((e as Error).message)); return null; }
    finally { setLoading(false); }
  }, []);

  // "Sync from PACT": queue a fresh Stage-wise BOM pull on the PACT worker, then wait (up to ~5 min) for the new
  // snapshot and reload the list. New / changed BOMs in PACT show up here without a new app build.
  const syncFromPact = async () => {
    if (syncing) return;
    const before = syncedAt;
    setSyncing("Asking PACT for the latest BOMs…"); setError(null);
    try {
      const r = await api.syncBomsFromPact();
      if (!r.ok) throw new Error(r.error || "sync could not be queued");
      const started = Date.now();
      while (Date.now() - started < 5 * 60 * 1000) {
        await new Promise((res) => setTimeout(res, 10000));
        setSyncing(`Syncing from PACT… ${Math.round((Date.now() - started) / 1000)} s (usually 1–3 min)`);
        const f = await api.getBomFeed().catch(() => null);
        if (f && f.syncedAt && f.syncedAt !== before) { setBoms(f.boms); setSyncedAt(f.syncedAt); Alert.alert("BOMs updated", `${f.boms.length} BOMs from PACT.`); return; }
        if (f && f.lastAttempt && f.lastAttempt.synced_at && f.lastAttempt.synced_at !== before && (f.lastAttempt.synced_at > (before || ""))) {
          throw new Error("PACT sync failed: " + (f.lastAttempt.error || f.lastAttempt.status || "no data"));
        }
      }
      throw new Error("PACT sync is taking longer than 5 minutes — the list will update on its own; tap Refresh later.");
    } catch (e) {
      const msg = String((e as Error).message); setError(msg); Alert.alert("BOM sync", msg);
    } finally { setSyncing(null); }
  };
  // The BOM snapshot is refreshed from PACT every day at 4:00 AM IST (and hourly) by the dashboard's scheduled sync.
  // Pick it up whenever the app comes back to the foreground or the Plan tab is opened -- an app left open overnight
  // otherwise kept yesterday's list. Rows already on the plan are kept.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") void loadBoms(); });
    return () => sub.remove();
  }, [loadBoms]);
  useFocusEffect(useCallback(() => { void loadBoms(); }, [loadBoms]));

  const addBom = (bom: Bom) => { if (!rows.some((r) => r.bomCode === bom.bomCode)) setRows((r) => [...r, rowFromBom(bom)]); setPickerOpen(false); setSearch(""); };
  // Batches may be a decimal; keep 3 decimals so 144000 / 96000 doesn't become 1.4999999.
  const setBatches = (code: string, b: number) => { if (b > 0 && isFinite(b)) patchRow(code, { batches: +b.toFixed(3) }); };
  const removeRow = (code: string) => setRows((r) => r.filter((x) => x.bomCode !== code));
  const patchRow = (code: string, patch: Partial<JobRow>) => setRows((r) => r.map((x) => (x.bomCode === code ? { ...x, ...patch } : x)));
  // Sec Pack: No by default; tap to switch. Yes auto-adds the product's secondary (carton) BOM row.
  const toggleSec = (code: string) => {
    const row = rows.find((x) => x.bomCode === code); if (!row) return;
    if (!row.secondaryPackaging && !bomsByCode[code]?.hasSecondaryPackaging)
      return Alert.alert("No secondary pack", "This product has no secondary-pack BOM linked in PACT.");
    patchRow(code, { secondaryPackaging: !row.secondaryPackaging });
  };

  const onSubmit = async () => {
    if (rows.length === 0) return Alert.alert("Nothing to submit", "Add at least one product.");
    setBusy(true); setError(null);
    try {
      const { jobs, pmrs } = buildVouchers(date, rows, bomsByCode);
      const res = await api.submit({ productionDate: date, createdBy: operator || "unknown", jobs, pmrs, dedupeKey: dedupeKey(date, rows) });
      setResult({ id: res.id, jobs: res.jobs, pmrs: res.pmrs });
      setRows([]);
      Alert.alert(res.deduped ? "Already queued" : "Queued for PACT ✅", `#${res.id} — ${res.jobs} job(s), ${res.pmrs} PMR(s).${res.deduped ? " (this day was already submitted)" : ""}`);
    } catch (e) {
      const msg = String((e as Error).message);
      setError(msg);
      Alert.alert("Submit failed", msg);   // make failures impossible to miss
    } finally { setBusy(false); }
  };

  const filtered = boms.filter((b) => b.name.toLowerCase().includes(search.toLowerCase()) || b.bomCode.toLowerCase().includes(search.toLowerCase()));

  return (
    <SafeAreaView style={styles.wrap} edges={["bottom"]}>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 120 }}>
        <Text style={styles.label}>Production date</Text>
        <View style={styles.dateRow}>
          <TouchableOpacity style={styles.stepBtn} onPress={() => setDate((d) => addDays(d, -1))}><Text style={styles.stepTxt}>‹</Text></TouchableOpacity>
          <TouchableOpacity style={styles.dateInput} onPress={() => setCalOpen(true)}>
            <Text style={styles.dateTxt}>{date}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.stepBtn} onPress={() => setDate((d) => addDays(d, 1))}><Text style={styles.stepTxt}>›</Text></TouchableOpacity>
        </View>
        <View style={styles.quickRow}>
          <TouchableOpacity onPress={() => setDate(new Date().toISOString().slice(0, 10))}><Text style={styles.quick}>Today</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setDate(tomorrow())}><Text style={styles.quick}>Tomorrow</Text></TouchableOpacity>
          {loading ? <ActivityIndicator color={theme.brand} /> : <Text style={styles.bomCount}>{boms.length} BOMs</Text>}
        </View>
        <View style={styles.syncRow}>
          <Text style={styles.syncTxt}>{syncing || (syncedAt ? `BOMs synced from PACT ${new Date(syncedAt).toLocaleString()}` : "BOM list not synced yet")}</Text>
          <TouchableOpacity style={[styles.syncBtn, (!!syncing || loading) && { opacity: 0.5 }]} disabled={!!syncing || loading} onPress={syncFromPact}>
            {syncing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.syncBtnTxt}>⟳ Sync from PACT</Text>}
          </TouchableOpacity>
        </View>

        {error ? <Text style={styles.err}>{error}</Text> : null}

        {result ? (
          <View style={styles.banner}>
            <Text style={styles.bannerTitle}>✅ Queued for PACT</Text>
            <Text style={styles.bannerTxt}>{result.jobs} job{result.jobs !== 1 ? "s" : ""} · {result.pmrs} PMR{result.pmrs !== 1 ? "s" : ""} — the PACT worker will post them and fill the voucher numbers.</Text>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
              <Button title="Track on Submitted" onPress={() => router.push("/(tabs)/submitted")} style={{ flex: 1 }} />
              <Button title="Plan another" variant="ghost" onPress={() => setResult(null)} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <>
            <TouchableOpacity style={styles.addBtn} onPress={() => setPickerOpen(true)} disabled={loading || !!error}>
              <Text style={styles.addTxt}>+ Add product (BOM)</Text>
            </TouchableOpacity>

            {displayRows.length === 0 ? (
              <Text style={styles.empty}>No products yet. Live from your PACT BOM feed — tap “Add product”.</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingVertical: 4 }}>
                <View>
                  <View style={[styles.tr, styles.thead]}>
                    <Text style={[styles.cell, styles.th, styles.cSno]}>#</Text>
                    <Text style={[styles.cell, styles.th, styles.cName]}>BOM name</Text>
                    <Text style={[styles.cell, styles.th, styles.cQty]}>S1 Qty</Text>
                    <Text style={[styles.cell, styles.th, styles.cUom, { textAlign: "center" }]}>UOM</Text>
                    <Text style={[styles.cell, styles.th, styles.cQty]}>S2 Qty</Text>
                    <Text style={[styles.cell, styles.th, styles.cUom, { textAlign: "center" }]}>UOM</Text>
                    <Text style={[styles.cell, styles.th, styles.cSec]}>Sec Pack</Text>
                    <Text style={[styles.cell, styles.th, styles.cBatch]}>Batches</Text>
                    <Text style={[styles.cell, styles.th, styles.cAct]}></Text>
                  </View>
                  {displayRows.map((r, i) => {
                    const auto = !!r.autoFromSecondaryOf;
                    return (
                      <View key={r.bomCode} style={[styles.tr, auto && styles.trAuto]}>
                        <Text style={[styles.cell, styles.cSno]}>{i + 1}</Text>
                        <View style={[styles.cell, styles.cName]}>
                          <Text style={styles.nameTxt}>{r.bomName}</Text>
                          <Text style={styles.codeTxt}>{r.bomCode}{auto ? "  · AUTO PACK" : ""}</Text>
                        </View>
                        {/* S1 / S2 show the TOTAL output for all batches (per-batch output x batches). Typing a total
                            sets the batches to match (decimal allowed); changing batches rescales both. */}
                        {auto || !r.stage1Qty ? <Text style={[styles.cell, styles.cQty]}>{fmtQty(auto ? r.stage1Qty : 0)}</Text> : (
                          <NumInput style={[styles.cell, styles.cQty, styles.cellInput]} value={r.stage1Qty * batchCount(r.batches)} onCommit={(v) => setBatches(r.bomCode, v / r.stage1Qty)} />
                        )}
                        <UomCell qty={auto ? r.stage1Qty : r.stage1Qty * batchCount(r.batches)} uom={r.stage1Uom} defUom={r.stage1DefUom} name={r.bomName} per={r.stage1DefPer} />
                        {auto || !r.stage2Qty ? <Text style={[styles.cell, styles.cQty]}>{fmtQty(auto ? r.stage2Qty : 0)}</Text> : (
                          <NumInput style={[styles.cell, styles.cQty, styles.cellInput]} value={r.stage2Qty * batchCount(r.batches)} onCommit={(v) => setBatches(r.bomCode, v / r.stage2Qty)} />
                        )}
                        <UomCell qty={auto ? r.stage2Qty : r.stage2Qty * batchCount(r.batches)} uom={r.stage2Uom} defUom={r.stage2DefUom} name={r.bomName} />
                        {auto ? <Text style={[styles.cell, styles.cSec, { color: theme.muted }]}>—</Text> : (
                          <TouchableOpacity style={[styles.cell, styles.cSec]} onPress={() => toggleSec(r.bomCode)}>
                            <Text style={[styles.secPill, r.secondaryPackaging ? styles.secYes : styles.secNo]}>{r.secondaryPackaging ? "YES" : "NO"}</Text>
                          </TouchableOpacity>
                        )}
                        {auto ? <Text style={[styles.cell, styles.cBatch]}>{fmtQty(batchCount(r.batches))}</Text> : (
                          <View style={[styles.cell, styles.cBatch, { flexDirection: "row", alignItems: "center", justifyContent: "center" }]}>
                            <TouchableOpacity onPress={() => { const b = batchCount(r.batches); if (b > 1) setBatches(r.bomCode, b - 1); }}><Text style={styles.batchBtn}>−</Text></TouchableOpacity>
                            <NumInput style={styles.batchInput} value={batchCount(r.batches)} onCommit={(v) => setBatches(r.bomCode, v)} />
                            <TouchableOpacity onPress={() => setBatches(r.bomCode, batchCount(r.batches) + 1)}><Text style={styles.batchBtn}>+</Text></TouchableOpacity>
                          </View>
                        )}
                        <View style={[styles.cell, styles.cAct]}>{!auto ? <TouchableOpacity onPress={() => removeRow(r.bomCode)}><Text style={{ color: theme.danger, fontWeight: "700" }}>✕</Text></TouchableOpacity> : null}</View>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            )}

            {displayRows.length > 0 ? (
              <Text style={styles.summary}>Will create {displayRows.length} job{displayRows.length !== 1 ? "s" : ""} and {displayRows.reduce((n, r) => n + pmrCount(r.batches), 0)} PMR(s).</Text>
            ) : null}
          </>
        )}
      </ScrollView>

      {!result && rows.length > 0 ? (
        <View style={styles.bar}>
          <Button title="Clear" variant="ghost" onPress={() => setRows([])} style={{ flex: 1 }} />
          <Button title={busy ? "Submitting…" : "Submit to PACT"} onPress={onSubmit} disabled={busy} style={{ flex: 2 }} />
        </View>
      ) : null}

      <CalendarModal visible={calOpen} value={date} onPick={setDate} onClose={() => setCalOpen(false)} />

      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>Select product</Text>
            <TouchableOpacity onPress={() => setPickerOpen(false)}><Text style={styles.modalClose}>Done</Text></TouchableOpacity>
          </View>
          <TextInput style={styles.searchInput} value={search} onChangeText={setSearch} placeholder="Search name or BOM code" autoFocus placeholderTextColor={theme.muted} />
          <FlatList
            data={filtered}
            keyExtractor={(b) => b.bomCode}
            contentContainerStyle={{ padding: 12 }}
            initialNumToRender={20}
            renderItem={({ item }) => {
              const added = rows.some((r) => r.bomCode === item.bomCode);
              return (
                <TouchableOpacity style={[styles.pick, added && { opacity: 0.4 }]} disabled={added} onPress={() => addBom(item)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickName}>{item.name}</Text>
                    <Text style={styles.pickMeta}>{item.bomCode} · {item.category || "—"} · S1:{item.stage1.length} S2:{item.stage2.length}{item.hasSecondaryPackaging ? " · sec-pack" : ""}</Text>
                  </View>
                  <Text style={styles.pickAdd}>{added ? "✓" : "+"}</Text>
                </TouchableOpacity>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  label: { fontSize: 13, fontWeight: "600", color: theme.muted, marginBottom: 6 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: { width: 44, height: 44, borderRadius: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center" },
  stepTxt: { fontSize: 22, color: theme.brand, fontWeight: "800" },
  dateInput: { flex: 1, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12, alignItems: "center" },
  dateTxt: { fontSize: 17, color: theme.text },
  quickRow: { flexDirection: "row", gap: 16, marginTop: 8, alignItems: "center" },
  quick: { color: theme.brand, fontWeight: "700", fontSize: 13 },
  bomCount: { color: theme.muted, fontSize: 12, marginLeft: "auto" },
  syncRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 10 },
  syncTxt: { flex: 1, color: theme.muted, fontSize: 12 },
  syncBtn: { backgroundColor: theme.brand, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, minWidth: 130, alignItems: "center" },
  syncBtnTxt: { color: "#fff", fontWeight: "700", fontSize: 13 },
  err: { color: theme.danger, marginTop: 10 },
  banner: { marginTop: 14, borderWidth: 1, borderColor: theme.ok, backgroundColor: theme.ok + "12", borderRadius: 12, padding: 14 },
  bannerTitle: { fontSize: 16, fontWeight: "800", color: theme.text },
  bannerTxt: { fontSize: 14, color: theme.muted, marginTop: 3 },
  addBtn: { marginTop: 16, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.brand, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  addTxt: { color: theme.brand, fontWeight: "700", fontSize: 15 },
  empty: { textAlign: "center", color: theme.muted, marginTop: 24, fontSize: 14, paddingHorizontal: 20, lineHeight: 20 },
  summary: { marginTop: 12, color: theme.text, fontWeight: "600", fontSize: 13 },
  tr: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.card },
  thead: { backgroundColor: theme.brand, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  th: { color: "#fff", fontWeight: "700", fontSize: 12 },
  trAuto: { backgroundColor: "#fff7ec" },
  cell: { paddingHorizontal: 6, paddingVertical: 10, fontSize: 13, color: theme.text },
  cellInput: { borderWidth: 1, borderColor: theme.border, borderRadius: 6, marginHorizontal: 4, paddingVertical: 6, textAlign: "center", backgroundColor: "#fff" },
  cSno: { width: 28, textAlign: "center" }, cName: { width: 150 }, cQty: { width: 84, textAlign: "center" }, cUom: { width: 78, alignItems: "center" }, uomL1: { fontSize: 12, color: theme.muted, textAlign: "center" }, uomDef: { fontSize: 11, color: theme.brand, fontWeight: "600", textAlign: "center", marginTop: 1 }, cSec: { width: 70, alignItems: "center", textAlign: "center" }, secPill: { fontWeight: "800", fontSize: 12, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, overflow: "hidden", borderWidth: 1 }, secYes: { color: "#fff", backgroundColor: theme.accent, borderColor: theme.accent }, secNo: { color: theme.muted, backgroundColor: "#fff", borderColor: theme.border }, cBatch: { width: 110, textAlign: "center" }, cAct: { width: 34, alignItems: "center" },
  nameTxt: { fontSize: 13, fontWeight: "600", color: theme.text }, codeTxt: { fontSize: 10, color: theme.muted },
  batchBtn: { fontSize: 20, color: theme.brand, fontWeight: "800", paddingHorizontal: 6 }, batchNum: { minWidth: 20, textAlign: "center", fontWeight: "700", color: theme.text },
  batchInput: { width: 46, textAlign: "center", fontWeight: "700", color: theme.text, borderWidth: 1, borderColor: theme.border, borderRadius: 6, paddingVertical: 4, backgroundColor: "#fff" },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, padding: 12, backgroundColor: theme.card, borderTopWidth: 1, borderColor: theme.border },
  modalHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderBottomWidth: 1, borderColor: theme.border },
  modalTitle: { fontSize: 18, fontWeight: "800", color: theme.text }, modalClose: { color: theme.brand, fontWeight: "700", fontSize: 15 },
  searchInput: { margin: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: theme.text },
  pick: { flexDirection: "row", alignItems: "center", backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 12, marginBottom: 8 },
  pickName: { fontSize: 15, fontWeight: "600", color: theme.text }, pickMeta: { fontSize: 12, color: theme.muted, marginTop: 2 }, pickAdd: { fontSize: 22, color: theme.brand, fontWeight: "800", paddingHorizontal: 8 },
});
