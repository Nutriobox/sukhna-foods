import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { stockApi, addDays } from "../../src/stock";
import { reportRows } from "../../src/stock-core";
import { theme } from "../../src/theme";
import type { ReportRow } from "../../../shared/stock-types";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));
const ddmmyyyy = (iso: string) => iso.split("-").reverse().join("/");

export default function StockReport() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (d: string) => {
    try { setRows(reportRows(await stockApi.getReport(d), d)); }
    catch { setRows([]); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { setLoading(true); void load(date); }, [load, date]));

  const totals = rows.reduce((a, r) => ({ ideal: a.ideal + r.idealWipQty, punched: a.punched + r.punchedQty, pending: a.pending + r.pendingQty }), { ideal: 0, punched: 0, pending: 0 });

  return (
    <SafeAreaView style={styles.wrap} edges={["bottom"]}>
      <View style={styles.dateRow}>
        <TouchableOpacity style={styles.stepBtn} onPress={() => setDate((d) => addDays(d, -1))}><Text style={styles.stepTxt}>‹</Text></TouchableOpacity>
        <View style={styles.dateBox}><Text style={styles.dateTxt}>{ddmmyyyy(date)}</Text></View>
        <TouchableOpacity style={styles.stepBtn} onPress={() => setDate((d) => addDays(d, 1))}><Text style={styles.stepTxt}>›</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setDate(new Date().toISOString().slice(0, 10))}><Text style={styles.today}>Today</Text></TouchableOpacity>
      </View>

      {loading ? <View style={styles.center}><ActivityIndicator color={theme.brand} /></View> : (
        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(date); }} tintColor={theme.brand} />}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={[styles.tr, styles.thead]}>
                <Text style={[styles.cell, styles.th, styles.cJob]}>Job Name</Text>
                <Text style={[styles.cell, styles.th, styles.cNo]}>Batch</Text>
                <Text style={[styles.cell, styles.th, styles.cNum]}>Ideal WIP</Text>
                <Text style={[styles.cell, styles.th, styles.cNum]}>Punched</Text>
                <Text style={[styles.cell, styles.th, styles.cNum]}>Pending</Text>
                <Text style={[styles.cell, styles.th, styles.cChallan]}>Challan</Text>
              </View>
              {rows.length === 0 ? (
                <Text style={styles.empty}>No stock entries posted on {ddmmyyyy(date)}.</Text>
              ) : rows.map((r, i) => (
                <View key={`${r.jobName}#${r.batchNo}#${i}`} style={styles.tr}>
                  <View style={[styles.cell, styles.cJob]}>
                    <Text style={styles.jobTxt} numberOfLines={1}>{r.jobName.replace(/ \d{2}-\d{2}-\d{4}.*$/, "")}</Text>
                    <Text style={styles.kindTxt}>{r.kind}</Text>
                  </View>
                  <Text style={[styles.cell, styles.cNo]}>{r.batchNo}</Text>
                  <Text style={[styles.cell, styles.cNum]}>{fmt(r.idealWipQty)}</Text>
                  <Text style={[styles.cell, styles.cNum, { color: theme.brand, fontWeight: "700" }]}>{fmt(r.punchedQty)}</Text>
                  <Text style={[styles.cell, styles.cNum, { color: r.pendingQty > 0 ? theme.danger : r.pendingQty < 0 ? theme.accent : theme.ok, fontWeight: "700" }]}>{fmt(r.pendingQty)}</Text>
                  <Text style={[styles.cell, styles.cChallan]}>{r.challanNo}</Text>
                </View>
              ))}
              {rows.length ? (
                <View style={[styles.tr, styles.trTotal]}>
                  <Text style={[styles.cell, styles.cJob, styles.totLbl]}>Total · {rows.length} entries</Text>
                  <Text style={[styles.cell, styles.cNo]}></Text>
                  <Text style={[styles.cell, styles.cNum, styles.totLbl]}>{fmt(totals.ideal)}</Text>
                  <Text style={[styles.cell, styles.cNum, styles.totLbl]}>{fmt(totals.punched)}</Text>
                  <Text style={[styles.cell, styles.cNum, styles.totLbl]}>{fmt(totals.pending)}</Text>
                  <Text style={[styles.cell, styles.cChallan]}></Text>
                </View>
              ) : null}
            </View>
          </ScrollView>
          <Text style={styles.note}>Ideal WIP / Punched / Pending for every Stock Issue + WIP entry posted on the selected date. Pending = Ideal − Punched (−ve = excess).</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  center: { padding: 40, alignItems: "center" },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border },
  stepBtn: { width: 40, height: 40, borderRadius: 10, backgroundColor: theme.bg, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center" },
  stepTxt: { fontSize: 20, color: theme.brand, fontWeight: "800" },
  dateBox: { flex: 1, alignItems: "center", paddingVertical: 10, borderWidth: 1, borderColor: theme.border, borderRadius: 10, backgroundColor: theme.bg },
  dateTxt: { fontSize: 16, fontWeight: "700", color: theme.text },
  today: { color: theme.brand, fontWeight: "700", fontSize: 13, paddingHorizontal: 6 },
  tr: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.card },
  thead: { backgroundColor: theme.brand, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  th: { color: "#fff", fontWeight: "700", fontSize: 12 },
  trTotal: { backgroundColor: "#eef4ef" },
  cell: { paddingHorizontal: 8, paddingVertical: 11, fontSize: 13, color: theme.text },
  cJob: { width: 150 }, cNo: { width: 50, textAlign: "center" }, cNum: { width: 78, textAlign: "right" }, cChallan: { width: 92 },
  jobTxt: { fontSize: 13, fontWeight: "600", color: theme.text }, kindTxt: { fontSize: 10, color: theme.muted, marginTop: 1 },
  totLbl: { fontWeight: "800", color: theme.text },
  empty: { padding: 28, color: theme.muted, textAlign: "center", fontSize: 14, width: 300 },
  note: { color: theme.muted, fontSize: 12, marginTop: 14, lineHeight: 18 },
});
