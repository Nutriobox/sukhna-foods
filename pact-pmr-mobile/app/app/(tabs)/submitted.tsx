import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, FlatList, RefreshControl, TouchableOpacity, ActivityIndicator } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, ProductionSubmission } from "../../src/api";
import { theme } from "../../src/theme";

function StatusPill({ status }: { status: string }) {
  const color = status === "posted" ? theme.ok : status === "error" ? theme.danger : status === "processing" ? theme.accent : theme.muted;
  return (
    <View style={[styles.pill, { borderColor: color, backgroundColor: color + "18" }]}>
      <Text style={{ color, fontSize: 11, fontWeight: "800" }}>{status.toUpperCase()}</Text>
    </View>
  );
}

// While PACT works on a submission the worker writes note = "progress:<pct>|<current step>".
function parseProgress(note?: string): { pct: number; label: string } | null {
  const m = /^progress:(\d+)\|(.*)$/.exec(note || "");
  return m ? { pct: Math.min(100, Number(m[1])), label: m[2] } : null;
}

export default function Submitted() {
  const [items, setItems] = useState<ProductionSubmission[]>([]);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setItems(await api.getSubmitted()); }
    catch (e) { setError(String((e as Error).message)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { setLoading(true); void load(); }, [load]));
  // Auto-refresh every 5 s while anything is still queued / processing.
  const busy = items.some((x) => x.status === "processing" || x.status === "queued");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => { void load(); }, 5000);
    return () => clearInterval(t);
  }, [busy, load]);

  if (loading) return <View style={styles.center}><ActivityIndicator color={theme.brand} /></View>;

  return (
    <View style={styles.wrap}>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(x) => String(x.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={theme.brand} />}
        ListEmptyComponent={!error ? <Text style={styles.empty}>Nothing submitted yet. Plan a production day and submit it.</Text> : null}
        renderItem={({ item }) => {
          const jobs = item.payload?.jobs || [];
          const jobNo = Object.fromEntries((item.result?.jobs || []).map((j) => [j.bomCode, j.jobNo]));
          const pmrNo: Record<string, string | null> = {};
          for (const p of item.result?.pmrs || []) pmrNo[`${p.jobBomCode}#${p.batchNo}`] = p.pmrNo;
          const open = expanded[item.id];
          const postedJobs = (item.result?.jobs || []).filter((j) => j.jobNo).length;
          const postedPmrs = (item.result?.pmrs || []).filter((p) => p.pmrNo && !String(p.pmrNo).startsWith("unconfirmed")).length;
          const prog = item.status === "processing" ? parseProgress(item.note) : null;
          return (
            <View style={styles.group}>
              <TouchableOpacity style={styles.groupHead} onPress={() => setExpanded((e) => ({ ...e, [item.id]: !e[item.id] }))}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupName}>{item.group_name}</Text>
                  <Text style={styles.groupMeta}>Jobs {postedJobs}/{jobs.length} · PMRs {postedPmrs}/{(item.payload?.pmrs || []).length} posted</Text>
                  {prog ? (
                    <View style={{ marginTop: 6 }}>
                      <View style={styles.barTrack}><View style={[styles.barFill, { width: `${prog.pct}%` }]} /></View>
                      <Text style={styles.progTxt}>{prog.pct}% · {prog.label}</Text>
                    </View>
                  ) : item.status === "queued" ? (
                    <Text style={styles.progTxt}>Waiting for PACT…</Text>
                  ) : item.note && !item.note.startsWith("progress:") ? <Text style={styles.note}>{item.note}</Text> : null}
                </View>
                <StatusPill status={item.status} />
                <Text style={styles.chev}>{open ? "▾" : "▸"}</Text>
              </TouchableOpacity>
              {open ? jobs.map((j) => {
                const batches = (item.payload?.pmrs || []).filter((p) => p.jobBomCode === j.bomCode).sort((a, b) => a.batchNo - b.batchNo);
                return (
                  <View key={j.bomCode} style={styles.jobCard}>
                    <Text style={styles.jobName}>{j.docName}{j.isPack ? "  · pack" : ""}</Text>
                    <Text style={styles.jobNo}>{jobNo[j.bomCode] ? `Job No: ${jobNo[j.bomCode]}` : "Job No: — (pending)"}</Text>
                    {batches.map((p) => (
                      <View key={p.batchNo} style={styles.pmrRow}>
                        <Text style={styles.pmrBatch}>Batch {p.batchNo}{p.batchQty && p.batchQty !== 1 ? ` (${p.batchQty})` : ""}</Text>
                        <Text style={styles.pmrNo}>{pmrNo[`${j.bomCode}#${p.batchNo}`] || "—"}</Text>
                        <Text style={styles.pmrLines}>{p.lines.length} materials</Text>
                      </View>
                    ))}
                  </View>
                );
              }) : null}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg },
  empty: { textAlign: "center", color: theme.muted, marginTop: 48, fontSize: 15, paddingHorizontal: 30, lineHeight: 21 },
  err: { color: theme.danger, padding: 14 },
  group: { marginBottom: 8 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 14 },
  groupName: { fontSize: 16, fontWeight: "800", color: theme.text },
  groupMeta: { fontSize: 12, color: theme.muted, marginTop: 2 },
  note: { fontSize: 11, color: theme.danger, marginTop: 3 },
  chev: { fontSize: 18, color: theme.muted },
  jobCard: { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 12, marginTop: 8, marginLeft: 10 },
  jobName: { fontSize: 14, fontWeight: "700", color: theme.text },
  jobNo: { fontSize: 12, color: theme.brand, fontWeight: "600", marginTop: 3, marginBottom: 6 },
  pmrRow: { flexDirection: "row", alignItems: "center", paddingVertical: 4, borderTopWidth: 1, borderColor: theme.border },
  pmrBatch: { width: 70, fontSize: 13, color: theme.text, fontWeight: "600" },
  pmrNo: { flex: 1, fontSize: 13, color: theme.muted },
  pmrLines: { fontSize: 12, color: theme.muted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: theme.border, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3, backgroundColor: theme.accent },
  progTxt: { fontSize: 11, color: theme.muted, marginTop: 3 },
});
