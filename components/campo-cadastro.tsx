import { ReactNode } from "react";
import { StyleSheet, Text, TextInput, TextInputProps, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type Props = TextInputProps & {
  label: string;
  icone: keyof typeof Ionicons.glyphMap;
  erro?: string;
  prefixo?: string;
  direita?: ReactNode;
};

export default function CampoCadastro({ label, icone, erro, prefixo, direita, style, ...rest }: Props) {
  return (
    <View style={s.bloco}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.wrap, erro ? s.wrapErro : null]}>
        <Ionicons name={icone} size={16} color="#94A3B8" style={s.icone} />
        {prefixo ? <Text style={s.prefixo}>{prefixo}</Text> : null}
        <TextInput style={[s.input, style]} placeholderTextColor="#94A3B8" {...rest} />
        {direita}
      </View>
      {erro ? <Text style={s.erro}>{erro}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  bloco: { marginBottom: 14 },
  label: { fontSize: 12, color: "#475569", marginBottom: 6, fontWeight: "500" },
  wrap: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#e2e8f0",
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: "#f8fafc",
  },
  wrapErro: { borderColor: "#ef4444" },
  icone: { marginRight: 8 },
  prefixo: { fontSize: 14, color: "#0b6b6b", fontWeight: "600", marginRight: 6 },
  input: { flex: 1, fontSize: 14, color: "#0f172a" },
  erro: { color: "#ef4444", fontSize: 11, marginTop: 4 },
});
