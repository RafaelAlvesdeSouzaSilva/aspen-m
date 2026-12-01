import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useI18n } from "@/contexts/i18n";
import AvisoPermissoes from "@/components/aviso-permissoes";
import { usePermissoesAspen } from "@/services/permissoes";
import { listarAspenKeysPareadas, type AspenKeyPareada } from "@/services/aspen-keys-local";
import { chaveErroEnvio, textoVisto, useRastreioAspenKey, type Proximidade } from "@/services/aspen-key-tracker";

const FAIXAS: Record<Proximidade, { cor: string; texto: string; pulso: number; haptico: number }> = {
  muito_perto: { cor: "#16a34a", texto: "Muito perto", pulso: 700, haptico: 250 },
  perto: { cor: "#eab308", texto: "Perto", pulso: 1000, haptico: 600 },
  medio: { cor: "#f97316", texto: "Média distância", pulso: 1400, haptico: 1200 },
  longe: { cor: "#ef4444", texto: "Longe", pulso: 1900, haptico: 2200 },
};
const COR_FORA = "#64748b";

export default function Radar() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, t } = useI18n();
  const { estado: perm } = usePermissoesAspen();
  const [chave, setChave] = useState<AspenKeyPareada | null>(null);
  const [focado, setFocado] = useState(false);
  const pulso = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    listarAspenKeysPareadas().then((l) => setChave(l.find((k) => k.id === id) ?? null));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => setFocado(true), 800);
      return () => {
        clearTimeout(timer);
        setFocado(false);
      };
    }, []),
  );

  const r = useRastreioAspenKey(chave, !!chave && perm.pronto && focado, () => {});
  const faixa = r.visivelAgora && r.proximidade ? FAIXAS[r.proximidade] : null;
  const cor = faixa?.cor ?? COR_FORA;
  const periodoPulso = faixa?.pulso ?? 2200;

  useEffect(() => {
    pulso.setValue(0);
    const anim = Animated.loop(
      Animated.timing(pulso, { toValue: 1, duration: periodoPulso, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    anim.start();
    return () => anim.stop();
  }, [periodoPulso, pulso]);

  useEffect(() => {
    if (!r.visivelAgora || !r.proximidade) return;
    const alvo = FAIXAS[r.proximidade];
    const estilo =
      r.proximidade === "muito_perto" ? Haptics.ImpactFeedbackStyle.Heavy
        : r.proximidade === "perto" ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light;
    const timer = setInterval(() => Haptics.impactAsync(estilo).catch(() => {}), alvo.haptico);
    return () => clearInterval(timer);
  }, [r.visivelAgora, r.proximidade]);

  const escala = pulso.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] });
  const opacidade = pulso.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  const tendenciaInfo =
    r.tendencia === "esquentando" ? { icone: "trending-up" as const, texto: "Esquentando", cor: "#16a34a" }
      : r.tendencia === "esfriando" ? { icone: "trending-down" as const, texto: "Esfriando", cor: "#ef4444" }
        : r.tendencia === "estavel" ? { icone: "remove" as const, texto: "Estável", cor: colors.textMuted }
          : null;

  const titulo = faixa
    ? faixa.texto
    : r.ultimaVisaoEm
      ? "Fora de alcance"
      : "Procurando…";

  const envio = r.ultimoEnvio;
  const textoEnvio = !envio
    ? ""
    : envio.ok
      ? `Enviado ao Core às ${new Date(envio.em).toLocaleTimeString("pt-BR")}`
      : `Envio falhou: ${t(chaveErroEnvio(envio.codigo ?? "outro") as any)}`;

  return (
    <View style={[s.container, { backgroundColor: colors.bg }]}>
      <View style={[s.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={[s.btnVoltar, { backgroundColor: colors.inputBg }]} onPress={() => router.back()}>
          <Ionicons name="arrow-back-outline" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[s.headerTitulo, { color: colors.text }]} numberOfLines={1}>Procurar minha chave</Text>
        <View style={s.btnVoltar} />
      </View>

      <View style={s.centro}>
        <View style={s.radarWrap}>
          <Animated.View style={[s.pulso, { borderColor: cor, transform: [{ scale: escala }], opacity: opacidade }]} />
          <View style={[s.anel, { borderColor: cor, backgroundColor: colors.card }]}>
            <Ionicons name="key" size={34} color={cor} />
            <Text style={[s.faixa, { color: cor }]}>{titulo}</Text>
            {faixa && r.distanciaM != null ? (
              <Text style={[s.distancia, { color: colors.text }]}>~{r.distanciaM < 10 ? r.distanciaM.toFixed(1) : Math.round(r.distanciaM)} m</Text>
            ) : null}
          </View>
        </View>

        <Text style={[s.rssi, { color: colors.textSec }]}>
          {faixa && r.rssiAtual != null ? `${r.rssiAtual} dBm  (média ${Math.round(r.rssiMedio ?? r.rssiAtual)})` : "— dBm"}
        </Text>

        {tendenciaInfo && faixa ? (
          <View style={[s.tendencia, { borderColor: tendenciaInfo.cor }]}>
            <Ionicons name={tendenciaInfo.icone} size={18} color={tendenciaInfo.cor} />
            <Text style={[s.tendenciaTexto, { color: tendenciaInfo.cor }]}>{tendenciaInfo.texto}</Text>
          </View>
        ) : null}

        <Text style={[s.visto, { color: colors.textMuted }]}>{textoVisto(r.ultimaVisaoEm, r.agora)}</Text>
        {textoEnvio ? (
          <Text style={[s.envio, { color: envio && !envio.ok ? "#ef4444" : colors.textMuted }]}>{textoEnvio}</Text>
        ) : null}
        {r.erroScan ? <Text style={[s.envio, { color: "#ef4444" }]}>{r.erroScan}</Text> : null}
      </View>

      <AvisoPermissoes estado={perm} />
    </View>
  );
}

const TAM = 230;

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 56, paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 0.5, gap: 10 },
  btnVoltar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerTitulo: { fontSize: 16, fontWeight: "700", flex: 1, textAlign: "center" },
  centro: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 24 },
  radarWrap: { width: TAM * 1.4, height: TAM * 1.4, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  pulso: { position: "absolute", width: TAM, height: TAM, borderRadius: TAM / 2, borderWidth: 3 },
  anel: { width: TAM, height: TAM, borderRadius: TAM / 2, borderWidth: 10, alignItems: "center", justifyContent: "center", gap: 4 },
  faixa: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  distancia: { fontSize: 30, fontWeight: "800" },
  rssi: { fontSize: 14, fontWeight: "600" },
  tendencia: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  tendenciaTexto: { fontSize: 14, fontWeight: "700" },
  visto: { fontSize: 13 },
  envio: { fontSize: 12, textAlign: "center" },
});
