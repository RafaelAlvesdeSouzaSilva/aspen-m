import { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity,
  Animated, AppState, Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { useI18n } from "@/contexts/i18n";
import { abrirConfiguracoesNfc, iniciarSessaoHCE, pararSessaoHCE, type ErroHCE } from "@/services/nfc-hce";

const TEAL = "#0b6b6b";
const JANELA_S = 30;
const TAG_KEEP_AWAKE = "aspen-desbloqueio";

type Etapa = "aguardando_bio" | "aguardando_nfc" | "sucesso" | "erro";

const MSG_ERRO_NFC: Record<ErroHCE, string> = {
  naoSuportado: "NFC indisponível neste dispositivo.",
  nfcDesligado: "O NFC está desligado. Ligue-o nas configurações e tente de novo.",
  falha: "Não foi possível ativar o NFC. Tente novamente.",
};

export default function Desbloqueio() {
  const router = useRouter();
  const { theme, colors } = useI18n();

  const logo = theme === "dark"
    ? require("@/assets/images/logo-icone.png")
    : require("@/assets/images/logo-alt.png");

  const [etapa, setEtapa] = useState<Etapa>("aguardando_bio");
  const [mensagem, setMensagem] = useState("Confirme sua identidade");
  const [erroNfc, setErroNfc] = useState<ErroHCE | null>(null);
  const [segundos, setSegundos] = useState(JANELA_S);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const etapaRef = useRef<Etapa>("aguardando_bio");
  const fluxoRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const redirectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pausadoRef = useRef(false);
  const fimRef = useRef(0);

  const mudarEtapa = (e: Etapa) => {
    etapaRef.current = e;
    setEtapa(e);
  };

  const pararTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const encerrarJanela = useCallback(async () => {
    fluxoRef.current += 1;
    pararTimer();
    await pararSessaoHCE();
  }, []);

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.15, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  useEffect(() => {
    if (etapa !== "aguardando_nfc") return;
    activateKeepAwakeAsync(TAG_KEEP_AWAKE).catch(() => {});
    return () => {
      deactivateKeepAwake(TAG_KEEP_AWAKE).catch(() => {});
    };
  }, [etapa]);

  const liberar = useCallback(async (texto: string) => {
    await encerrarJanela();
    mudarEtapa("sucesso");
    setMensagem(texto);
    redirectRef.current = setTimeout(() => { router.replace("/(tabs)/dashboard"); }, 2000);
  }, [encerrarJanela, router]);

  const pedirBiometria = async (): Promise<boolean> => {
    mudarEtapa("aguardando_bio");
    setMensagem("Confirme sua identidade");
    try {
      const bioDisponivel = await LocalAuthentication.hasHardwareAsync();
      const bioRegistrada = await LocalAuthentication.isEnrolledAsync();
      if (!bioDisponivel || !bioRegistrada) {
        mudarEtapa("erro");
        setMensagem("Biometria não configurada no dispositivo");
        return false;
      }
      const resultado = await LocalAuthentication.authenticateAsync({
        promptMessage: "Confirme sua identidade para liberar o acesso",
        fallbackLabel: "Usar senha",
        cancelLabel: "Cancelar",
        disableDeviceFallback: false,
      });
      if (!resultado.success) {
        mudarEtapa("erro");
        setMensagem("Biometria não reconhecida. Tente novamente.");
        return false;
      }
      return true;
    } catch {
      mudarEtapa("erro");
      setMensagem("Erro ao verificar biometria.");
      return false;
    }
  };

  const aoLerHCE = (meu: number) => () => {
    if (fluxoRef.current === meu && etapaRef.current === "aguardando_nfc") {
      liberar("Presença confirmada na chave!");
    }
  };

  const abrirJanelaNfc = async (meu: number) => {
    pausadoRef.current = false;
    const r = await iniciarSessaoHCE(aoLerHCE(meu));
    if (meu !== fluxoRef.current) {
      await pararSessaoHCE();
      return;
    }
    if (!r.ok) {
      setErroNfc(r.erro);
      mudarEtapa("erro");
      setMensagem(MSG_ERRO_NFC[r.erro]);
      return;
    }
    const fim = Date.now() + JANELA_S * 1000;
    fimRef.current = fim;
    setSegundos(JANELA_S);
    mudarEtapa("aguardando_nfc");
    setMensagem("Aproxime o celular da sua Aspen Key");
    pararTimer();
    timerRef.current = setInterval(() => {
      if (fluxoRef.current !== meu) {
        pararTimer();
        return;
      }
      const restante = Math.ceil((fim - Date.now()) / 1000);
      if (restante > 0) {
        setSegundos(restante);
        return;
      }
      encerrarJanela();
      mudarEtapa("erro");
      setMensagem("Tempo esgotado. Aproxime a chave e tente de novo.");
    }, 250);
  };

  const iniciarFluxo = async () => {
    await encerrarJanela();
    const meu = fluxoRef.current;
    setErroNfc(null);
    setSegundos(JANELA_S);
    const ok = await pedirBiometria();
    if (!ok || meu !== fluxoRef.current) return;
    await abrirJanelaNfc(meu);
  };

  useEffect(() => {
    iniciarFluxo();
    return () => {
      fluxoRef.current += 1;
      pararTimer();
      pararSessaoHCE();
      if (redirectRef.current) clearTimeout(redirectRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", async (estado) => {
      if (etapaRef.current !== "aguardando_nfc") return;
      if (estado !== "active") {
        pausadoRef.current = true;
        await pararSessaoHCE();
        return;
      }
      if (!pausadoRef.current) return;
      pausadoRef.current = false;
      if (Date.now() >= fimRef.current) return;
      const meu = fluxoRef.current;
      const r = await iniciarSessaoHCE(aoLerHCE(meu));
      if (meu !== fluxoRef.current) {
        await pararSessaoHCE();
        return;
      }
      if (!r.ok) {
        await encerrarJanela();
        setErroNfc(r.erro);
        mudarEtapa("erro");
        setMensagem(MSG_ERRO_NFC[r.erro]);
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encerrarJanela]);

  const tentar = () => {
    iniciarFluxo();
  };

  const simular = () => {
    liberar("Acesso liberado com sucesso!");
  };

  const config = {
    aguardando_nfc: { icon: "wifi-outline" as const, cor: TEAL, fundo: theme === "dark" ? "#0d3333" : "#e6f4f4" },
    aguardando_bio: { icon: "finger-print-outline" as const, cor: "#f59e0b", fundo: theme === "dark" ? "#3d2e00" : "#fef3c7" },
    sucesso: { icon: "checkmark-circle-outline" as const, cor: "#16a34a", fundo: theme === "dark" ? "#0d2e15" : "#dcfce7" },
    erro: { icon: "close-circle-outline" as const, cor: "#ef4444", fundo: theme === "dark" ? "#3d0d0d" : "#fee2e2" },
  };

  const atual = config[etapa];

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={[styles.btnVoltar, { backgroundColor: colors.inputBg }]} onPress={() => router.back()}>
          <Ionicons name="arrow-back-outline" size={22} color={colors.textSec} />
        </TouchableOpacity>
        <View style={styles.logoWrap}>
          <Image source={logo} style={{ width: 20, height: 20 }} resizeMode="contain" />
          <Text style={[styles.logoText, { color: colors.text }]}>ASPEN CORE</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      {/* Conteúdo central */}
      <View style={styles.centro}>
        <Animated.View
          style={[
            styles.iconePrincipal,
            { backgroundColor: atual.fundo },
            etapa === "aguardando_nfc" && { transform: [{ scale: pulseAnim }] },
          ]}
        >
          <Ionicons name={atual.icon} size={64} color={atual.cor} />
        </Animated.View>

        <Text style={[styles.titulo, { color: colors.text }]}>
          {etapa === "aguardando_nfc" && "Aproxime da chave"}
          {etapa === "aguardando_bio" && "Verificação biométrica"}
          {etapa === "sucesso" && "Acesso liberado!"}
          {etapa === "erro" && "Falha no acesso"}
        </Text>

        <Text style={[styles.mensagem, { color: colors.textSec }]}>{mensagem}</Text>

        {/* Passos */}
        {(etapa === "aguardando_nfc" || etapa === "aguardando_bio") && (
          <View style={styles.passosWrap}>
            <View style={styles.passo}>
              <View style={[styles.passoBola, { backgroundColor: etapa === "aguardando_bio" ? "#f59e0b" : TEAL }]}>
                <Ionicons name="finger-print-outline" size={16} color="white" />
              </View>
              <Text style={[styles.passoText, { color: colors.textMuted }]}>Biometria</Text>
              <View style={[styles.passoLinha, { backgroundColor: colors.border }, etapa === "aguardando_nfc" && { backgroundColor: TEAL }]} />
            </View>
            <View style={styles.passo}>
              <View style={[styles.passoBola, etapa === "aguardando_nfc" ? { backgroundColor: TEAL } : { backgroundColor: colors.border }]}>
                <Ionicons name="wifi-outline" size={16} color={etapa === "aguardando_nfc" ? "white" : colors.textMuted} />
              </View>
              <Text style={[styles.passoText, { color: colors.textMuted }]}>Aproximar</Text>
              <View style={[styles.passoLinha, { backgroundColor: colors.border }]} />
            </View>
            <View style={styles.passo}>
              <View style={[styles.passoBola, { backgroundColor: colors.border }]}>
                <Ionicons name="checkmark-outline" size={16} color={colors.textMuted} />
              </View>
              <Text style={[styles.passoText, { color: colors.textMuted }]}>Liberado</Text>
            </View>
          </View>
        )}

        {etapa === "aguardando_nfc" && (
          <Text style={[styles.contagem, { color: segundos <= 5 ? "#ef4444" : TEAL }]}>{segundos}s</Text>
        )}

        {etapa === "sucesso" && (
          <View style={styles.sucessoCard}>
            <Ionicons name="shield-checkmark-outline" size={20} color="#16a34a" />
            <Text style={styles.sucessoText}>Identidade verificada. Redirecionando...</Text>
          </View>
        )}

        {etapa === "erro" && (
          <TouchableOpacity style={styles.btnTentar} onPress={tentar}>
            <Ionicons name="refresh-outline" size={18} color="white" />
            <Text style={styles.btnTentarText}>Tentar novamente</Text>
          </TouchableOpacity>
        )}

        {etapa === "erro" && erroNfc === "nfcDesligado" && (
          <TouchableOpacity style={[styles.btnTeste, { borderColor: TEAL }]} onPress={abrirConfiguracoesNfc}>
            <Ionicons name="settings-outline" size={16} color={TEAL} />
            <Text style={[styles.btnTesteText, { color: TEAL }]}>Abrir configurações de NFC</Text>
          </TouchableOpacity>
        )}

        {(etapa === "aguardando_nfc" || (etapa === "erro" && erroNfc !== null)) && (
          <TouchableOpacity style={[styles.btnTeste, { borderColor: TEAL }]} onPress={simular}>
            <Ionicons name="finger-print-outline" size={16} color={TEAL} />
            <Text style={[styles.btnTesteText, { color: TEAL }]}>Simular aproximação da chave (demo)</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Rodapé */}
      <View style={styles.rodape}>
        <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
        <Text style={[styles.rodapeText, { color: colors.textMuted }]}>Conexão segura · Aspen Core</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 56, paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 0.5 },
  btnVoltar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  logoWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  logoText: { fontSize: 13, fontWeight: "700", letterSpacing: 0.8 },
  centro: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 20 },
  iconePrincipal: { width: 140, height: 140, borderRadius: 70, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  titulo: { fontSize: 24, fontWeight: "700", textAlign: "center" },
  mensagem: { fontSize: 15, textAlign: "center", lineHeight: 22 },
  contagem: { fontSize: 34, fontWeight: "800" },
  passosWrap: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  passo: { alignItems: "center", gap: 6 },
  passoBola: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  passoText: { fontSize: 11, fontWeight: "500" },
  passoLinha: { position: "absolute", top: 18, left: 36, width: 40, height: 2 },
  sucessoCard: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#dcfce7", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  sucessoText: { fontSize: 13, color: "#16a34a", fontWeight: "500" },
  btnTentar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#ef4444", paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12 },
  btnTentarText: { color: "white", fontWeight: "700", fontSize: 15 },
  btnTeste: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginTop: 8 },
  btnTesteText: { fontWeight: "600", fontSize: 14 },
  rodape: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingBottom: 36 },
  rodapeText: { fontSize: 12 },
});