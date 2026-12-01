import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "@/contexts/i18n";
import { marcarPedidoPermissoes, pedirPermissoesIniciais } from "@/services/permissoes";

export default function Permissoes() {
  const router = useRouter();
  const { t, colors } = useI18n();
  const [pedindo, setPedindo] = useState(false);
  const tr = (k: string) => t(k as any);

  const continuar = async () => {
    setPedindo(true);
    try {
      await pedirPermissoesIniciais();
    } finally {
      setPedindo(false);
      router.replace("/(tabs)/dashboard");
    }
  };

  const agoraNao = async () => {
    await marcarPedidoPermissoes();
    router.replace("/(tabs)/dashboard");
  };

  return (
    <View style={[s.container, { backgroundColor: colors.bg }]}>
      <View style={s.icone}>
        <Ionicons name="bluetooth-outline" size={36} color="white" />
      </View>
      <Text style={[s.titulo, { color: colors.text }]}>{tr("permTitulo")}</Text>
      <Text style={[s.texto, { color: colors.textSec }]}>{tr("permIntro")}</Text>
      <View style={[s.bloco, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[s.item, { color: colors.text }]}>{tr("permPorqueBt")}</Text>
        <Text style={[s.item, { color: colors.text }]}>{tr("permPorqueLoc")}</Text>
      </View>
      <TouchableOpacity style={[s.btn, pedindo && { opacity: 0.6 }]} onPress={continuar} disabled={pedindo}>
        {pedindo ? <ActivityIndicator color="white" /> : <Text style={s.btnTexto}>{tr("permContinuar")}</Text>}
      </TouchableOpacity>
      <TouchableOpacity onPress={agoraNao}>
        <Text style={[s.agoraNao, { color: colors.textSec }]}>{tr("permAgoraNao")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  icone: { width: 76, height: 76, borderRadius: 38, backgroundColor: "#0b6b6b", alignItems: "center", justifyContent: "center", marginBottom: 18 },
  titulo: { fontSize: 21, fontWeight: "700", marginBottom: 10, textAlign: "center" },
  texto: { fontSize: 14, textAlign: "center", lineHeight: 21, marginBottom: 18 },
  bloco: { alignSelf: "stretch", borderWidth: 0.5, borderRadius: 14, padding: 16, gap: 10, marginBottom: 24 },
  item: { fontSize: 13, lineHeight: 19 },
  btn: { backgroundColor: "#0b6b6b", borderRadius: 12, paddingVertical: 14, alignSelf: "stretch", alignItems: "center", marginBottom: 14 },
  btnTexto: { color: "white", fontWeight: "700", fontSize: 15 },
  agoraNao: { fontSize: 13, paddingVertical: 6 },
});
