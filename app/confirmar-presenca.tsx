import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useKeepAwake } from "expo-keep-awake";
import { abrirConfiguracoesNfc, iniciarSessaoHCE, pararSessaoHCE, type EventoHCE } from "@/services/nfc-hce";
import { useI18n } from "@/contexts/i18n";

type Estado = "iniciando" | "pronto" | "detectada" | "confirmada" | "nfcDesligado" | "naoSuportado" | "erro";

export default function ConfirmarPresenca() {
  useKeepAwake();
  const router = useRouter();
  const { colors } = useI18n();
  const [estado, setEstado] = useState<Estado>("iniciando");
  const [leituras, setLeituras] = useState(0);
  const [ultimoEvento, setUltimoEvento] = useState<string>("-");
  const focadoRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulso = useRef(new Animated.Value(0)).current;

  const desativar = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    await pararSessaoHCE();
  }, []);

  const tratarEvento = useCallback((evento: EventoHCE) => {
    setUltimoEvento(evento);
    setEstado("confirmada");
    setLeituras((n) => n + 1);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setEstado((e) => (e === "confirmada" ? "pronto" : e)), 3500);
  }, []);

  const ativar = useCallback(async () => {
    setEstado("iniciando");
    const r = await iniciarSessaoHCE(tratarEvento);
    if (!focadoRef.current) {
      await pararSessaoHCE();
      return;
    }
    if (r.ok) setEstado("pronto");
    else setEstado(r.erro === "naoSuportado" ? "naoSuportado" : r.erro === "nfcDesligado" ? "nfcDesligado" : "erro");
  }, [tratarEvento]);

  useFocusEffect(
    useCallback(() => {
      focadoRef.current = true;
      ativar();
      return () => {
        focadoRef.current = false;
        desativar();
      };
    }, [ativar, desativar]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (!focadoRef.current) return;
      if (s === "active") ativar();
      else desativar();
    });
    return () => sub.remove();
  }, [ativar, desativar]);

  const ativo = estado === "pronto" || estado === "detectada" || estado === "confirmada";

  useEffect(() => {
    if (!ativo) return;
    pulso.setValue(0);
    const anim = Animated.loop(
      Animated.timing(pulso, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    anim.start();
    return () => anim.stop();
  }, [ativo, pulso]);

  const cor = estado === "confirmada" ? "#16a34a" : ativo ? "#0b6b6b" : "#64748b";
  const escala = pulso.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] });
  const opacidade = pulso.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  const titulo =
    estado === "confirmada" ? "Presença confirmada"
      : estado === "detectada" ? "Chave detectada…"
        : estado === "pronto" ? "Aproxime do Aspen Key"
          : estado === "iniciando" ? "Ativando NFC…"
            : estado === "nfcDesligado" ? "NFC desligado"
              : estado === "naoSuportado" ? "NFC indisponível neste aparelho"
                : "Não foi possível ativar o NFC";

  const subtitulo =
    estado === "pronto" || estado === "detectada" || estado === "confirmada"
      ? "Encoste a parte de trás do celular na chave. A presença só vale com esta tela aberta."
      : estado === "nfcDesligado"
        ? "Ligue o NFC nas configurações do aparelho e volte para esta tela."
        : estado === "naoSuportado"
          ? "A confirmação por aproximação precisa de um Android com NFC."
          : estado === "erro"
            ? "Feche e abra esta tela de novo. Se continuar, o NFC pode estar ocupado por outro app."
            : "";

  return (
    <View style={[s.container, { backgroundColor: colors.bg }]}>
      <View style={[s.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={[s.btnVoltar, { backgroundColor: colors.inputBg }]} onPress={() => router.back()}>
          <Ionicons name="arrow-back-outline" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[s.headerTitulo, { color: colors.text }]} numberOfLines={1}>Confirmar presença</Text>
        <View style={s.btnVoltar} />
      </View>

      <View style={s.centro}>
        <View style={s.alvoWrap}>
          <Animated.View style={[s.pulso, { borderColor: cor, transform: [{ scale: escala }], opacity: ativo ? opacidade : 0 }]} />
          <View style={[s.alvo, { borderColor: cor, backgroundColor: colors.card }]}>
            <Ionicons name={estado === "confirmada" ? "checkmark-circle" : "wifi"} size={64} color={cor} />
          </View>
        </View>

        <Text style={[s.titulo, { color: estado === "confirmada" ? cor : colors.text }]}>{titulo}</Text>
        {subtitulo ? <Text style={[s.subtitulo, { color: colors.textSec }]}>{subtitulo}</Text> : null}
        {leituras > 0 ? <Text style={[s.contador, { color: colors.textMuted }]}>Confirmações nesta sessão: {leituras}</Text> : null}
        <Text style={[s.contador, { color: colors.textMuted }]}>Último evento NFC: {ultimoEvento}</Text>

        {estado === "nfcDesligado" && (
          <TouchableOpacity style={s.btn} onPress={abrirConfiguracoesNfc}>
            <Text style={s.btnTexto}>Abrir configurações de NFC</Text>
          </TouchableOpacity>
        )}
        {estado === "erro" && (
          <TouchableOpacity style={s.btn} onPress={ativar}>
            <Text style={s.btnTexto}>Tentar de novo</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const TAM = 190;

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 56, paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 0.5, gap: 10 },
  btnVoltar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerTitulo: { fontSize: 16, fontWeight: "700", flex: 1, textAlign: "center" },
  centro: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 28 },
  alvoWrap: { width: TAM * 1.5, height: TAM * 1.5, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  pulso: { position: "absolute", width: TAM, height: TAM, borderRadius: TAM / 2, borderWidth: 3 },
  alvo: { width: TAM, height: TAM, borderRadius: TAM / 2, borderWidth: 8, alignItems: "center", justifyContent: "center" },
  titulo: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  subtitulo: { fontSize: 14, textAlign: "center", lineHeight: 21 },
  contador: { fontSize: 12 },
  btn: { backgroundColor: "#0b6b6b", borderRadius: 12, paddingVertical: 13, paddingHorizontal: 22, marginTop: 6 },
  btnTexto: { color: "white", fontWeight: "700", fontSize: 14 },
});
