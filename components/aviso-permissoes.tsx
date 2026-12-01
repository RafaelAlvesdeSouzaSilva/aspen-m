import { useEffect, useState } from "react";
import { AppState, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n } from "@/contexts/i18n";
import { abrirAjuste, type EstadoPermissoes } from "@/services/permissoes";

export default function AvisoPermissoes({ estado }: { estado: EstadoPermissoes }) {
  const { t, colors } = useI18n();
  const [dispensado, setDispensado] = useState(false);
  const assinatura = estado.falta.join(",");

  useEffect(() => {
    setDispensado(false);
  }, [assinatura]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setDispensado(false);
    });
    return () => sub.remove();
  }, []);

  const visivel = estado.verificado && estado.falta.length > 0 && !dispensado;
  const tr = (k: string) => t(k as any);

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={() => setDispensado(true)}>
      <View style={s.fundo}>
        <View style={[s.caixa, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.icone}>
            <Ionicons name="alert-circle-outline" size={30} color="white" />
          </View>
          <Text style={[s.titulo, { color: colors.text }]}>{tr("permAvisoTitulo")}</Text>
          {estado.falta.map((f) => (
            <View key={f} style={s.item}>
              <Text style={[s.itemTitulo, { color: colors.text }]}>{tr(`perm_${f}`)}</Text>
              <Text style={[s.itemDesc, { color: colors.textSec }]}>{tr(`permDesc_${f}`)}</Text>
            </View>
          ))}
          <TouchableOpacity style={s.btn} onPress={() => abrirAjuste(estado.falta[0])}>
            <Text style={s.btnTexto}>{tr("permAbrirConfig")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setDispensado(true)}>
            <Text style={[s.agoraNao, { color: colors.textSec }]}>{tr("permAgoraNao")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: 24 },
  caixa: { width: "100%", borderRadius: 18, borderWidth: 0.5, padding: 22, gap: 10 },
  icone: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#0b6b6b", alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 4 },
  titulo: { fontSize: 17, fontWeight: "700", textAlign: "center", marginBottom: 6 },
  item: { gap: 2, marginBottom: 4 },
  itemTitulo: { fontSize: 14, fontWeight: "700" },
  itemDesc: { fontSize: 13, lineHeight: 18 },
  btn: { backgroundColor: "#0b6b6b", borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 8 },
  btnTexto: { color: "white", fontWeight: "700", fontSize: 14 },
  agoraNao: { textAlign: "center", fontSize: 13, paddingVertical: 8 },
});
