// Small month-view date picker (pure React Native, no native module, so it also works on web).
// Opens on the currently selected date; tapping a day returns it as "YYYY-MM-DD".
import React, { useEffect, useState } from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet, Pressable } from "react-native";
import { theme } from "./theme";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? { y: +m[1], m: +m[2] - 1 } : null; };

export function CalendarModal({ visible, value, onPick, onClose }: { visible: boolean; value: string; onPick: (v: string) => void; onClose: () => void }) {
  const now = new Date();
  const [view, setView] = useState(() => parse(value) || { y: now.getFullYear(), m: now.getMonth() });
  useEffect(() => { if (visible) setView(parse(value) || { y: now.getFullYear(), m: now.getMonth() }); }, [visible, value]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = iso(now.getFullYear(), now.getMonth(), now.getDate());
  const first = (new Date(view.y, view.m, 1).getDay() + 6) % 7;          // Monday-first column of day 1
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const step = (d: number) => setView((v) => { const t = new Date(v.y, v.m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; });

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.head}>
            <TouchableOpacity onPress={() => step(-1)} style={styles.nav}><Text style={styles.navTxt}>‹</Text></TouchableOpacity>
            <Text style={styles.title}>{MONTHS[view.m]} {view.y}</Text>
            <TouchableOpacity onPress={() => step(1)} style={styles.nav}><Text style={styles.navTxt}>›</Text></TouchableOpacity>
          </View>
          <View style={styles.row}>{DAYS.map((d) => <Text key={d} style={[styles.cell, styles.dow]}>{d}</Text>)}</View>
          {Array.from({ length: cells.length / 7 }, (_, r) => (
            <View key={r} style={styles.row}>
              {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
                if (!d) return <View key={i} style={styles.cell} />;
                const v = iso(view.y, view.m, d);
                const sel = v === value, isToday = v === today;
                return (
                  <TouchableOpacity key={i} style={[styles.cell, styles.day, isToday && styles.today, sel && styles.sel]} onPress={() => { onPick(v); onClose(); }}>
                    <Text style={[styles.dayTxt, sel && styles.selTxt]}>{d}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
          <TouchableOpacity onPress={onClose} style={styles.close}><Text style={styles.closeTxt}>Close</Text></TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center", padding: 16 },
  card: { width: "100%", maxWidth: 360, backgroundColor: theme.card, borderRadius: 14, padding: 14 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  nav: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  navTxt: { fontSize: 24, color: theme.brand, fontWeight: "800" },
  title: { fontSize: 16, fontWeight: "800", color: theme.text },
  row: { flexDirection: "row" },
  cell: { flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  dow: { fontSize: 12, color: theme.muted, fontWeight: "700", textAlign: "center", textAlignVertical: "center" },
  day: { borderRadius: 999, margin: 2 },
  dayTxt: { fontSize: 15, color: theme.text },
  today: { borderWidth: 1, borderColor: theme.brand },
  sel: { backgroundColor: theme.brand },
  selTxt: { color: "#fff", fontWeight: "800" },
  close: { alignSelf: "flex-end", marginTop: 8, padding: 6 },
  closeTxt: { color: theme.brand, fontWeight: "700", fontSize: 15 },
});
