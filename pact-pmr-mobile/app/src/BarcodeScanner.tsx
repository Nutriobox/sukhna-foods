// Reusable barcode scanner modal.
//
// Uses the device camera via expo-camera when the native module is available; otherwise
// (web, or module not installed) it degrades to a manual-entry field — which also works
// for a hardware scanner gun that types into the focused input. A manual field is shown
// in camera mode too, so there's always a fallback.
import React, { useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { theme } from "./theme";
import { Button } from "./ui";

// Load expo-camera lazily so the bundle still runs if the package/native module is absent.
let Camera: { CameraView?: any; useCameraPermissions?: any } = {};
try { Camera = require("expo-camera"); } catch { Camera = {}; }
const hasCamera = Platform.OS !== "web" && !!Camera.CameraView && !!Camera.useCameraPermissions;

export function ScannerModal({
  visible, title, onScan, onClose,
}: {
  visible: boolean;
  title?: string;
  onScan: (code: string) => void;     // return false-y nothing; parent decides what to do
  onClose: () => void;
}) {
  const [manual, setManual] = useState("");
  const lastRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [permission, requestPermission] = (Camera.useCameraPermissions ? Camera.useCameraPermissions() : [null, async () => {}]) as any;

  const emit = (code: string) => {
    const c = code.trim();
    if (!c) return;
    onScan(c);
  };

  const onBarcode = (res: { data: string }) => {
    const now = Date.now();
    // debounce repeated frames of the same code
    if (lastRef.current.code === res.data && now - lastRef.current.at < 1500) return;
    lastRef.current = { code: res.data, at: now };
    emit(res.data);
  };

  const cameraReady = hasCamera && permission?.granted;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.wrap} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Text style={styles.title}>{title || "Scan batch code"}</Text>
          <TouchableOpacity onPress={onClose}><Text style={styles.close}>Done</Text></TouchableOpacity>
        </View>

        {hasCamera ? (
          cameraReady ? (
            <View style={styles.cameraBox}>
              <Camera.CameraView
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ["qr", "ean13", "ean8", "code128", "code39", "upc_a", "upc_e", "itf14", "codabar", "pdf417"] }}
                onBarcodeScanned={onBarcode}
              />
              <View style={styles.reticle} pointerEvents="none" />
              <Text style={styles.hint}>Point at a batch barcode</Text>
            </View>
          ) : (
            <View style={styles.permBox}>
              <Text style={styles.permTxt}>Camera access is needed to scan barcodes.</Text>
              <Button title={permission ? "Grant camera access" : "Enable camera"} onPress={() => requestPermission?.()} />
            </View>
          )
        ) : (
          <View style={styles.permBox}>
            <Text style={styles.permTxt}>
              {Platform.OS === "web" ? "Camera scanning isn't available on web — type or scan the code below." : "Camera module not available — type or scan the code below."}
            </Text>
          </View>
        )}

        <View style={styles.manualRow}>
          <TextInput
            style={styles.manualInput}
            value={manual}
            onChangeText={setManual}
            placeholder="Enter / scan batch code"
            placeholderTextColor={theme.muted}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus={!hasCamera}
            onSubmitEditing={() => { emit(manual); setManual(""); }}
            returnKeyType="done"
          />
          <Button title="Add" onPress={() => { emit(manual); setManual(""); }} style={{ paddingHorizontal: 20 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.bg },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderBottomWidth: 1, borderColor: theme.border },
  title: { fontSize: 18, fontWeight: "800", color: theme.text },
  close: { color: theme.brand, fontWeight: "700", fontSize: 15 },
  cameraBox: { flex: 1, margin: 16, borderRadius: 16, overflow: "hidden", backgroundColor: "#000" },
  reticle: { position: "absolute", top: "30%", left: "15%", right: "15%", height: "32%", borderWidth: 3, borderColor: theme.accent, borderRadius: 14 },
  hint: { position: "absolute", bottom: 16, alignSelf: "center", color: "#fff", backgroundColor: "#000a", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, fontSize: 13 },
  permBox: { padding: 24, alignItems: "center", gap: 14, marginTop: 20 },
  permTxt: { color: theme.muted, fontSize: 14, textAlign: "center", lineHeight: 20 },
  manualRow: { flexDirection: "row", gap: 8, padding: 16, alignItems: "center", borderTopWidth: 1, borderColor: theme.border, backgroundColor: theme.card },
  manualInput: { flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: theme.text },
});
