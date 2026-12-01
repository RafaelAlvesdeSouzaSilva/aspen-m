import { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
// ATENÇÃO DE VERSÃO: o app está com newArchEnabled: false (confirmado no
// prompt de revisão do Aspen Network). A partir da v11, o
// @maplibre/maplibre-react-native exige a New Architecture e renomeia
// MapView -> Map. Enquanto newArchEnabled continuar false, instale uma
// versão anterior à v11 (ex: `npx expo install @maplibre/maplibre-react-native@10`)
// e mantenha a API abaixo (MapView/Camera/PointAnnotation). Se um dia a New
// Architecture for ativada no projeto, revisar este arquivo pra API nova.
import MapLibreGL from "@maplibre/maplibre-react-native";
import { useI18n } from "@/contexts/i18n";
import api from "@/services/api";
import {
  listarAspenKeysPareadas, atualizarLocalizacaoAspenKey, removerAspenKey, vincularApiDevice,
  calcularStatus, STATUS_INFO, type AspenKeyPareada,
} from "@/services/aspen-keys-local";
import {
  useRastreioAspenKey, textoVisto, faixaDistancia, chaveErroEnvio, classificarErroEnvio, salvarRssiRef,
} from "@/services/aspen-key-tracker";
import AvisoPermissoes from "@/components/aviso-permissoes";
import { usePermissoesAspen } from "@/services/permissoes";
import { listarLitesDaConta, vincularAutomatico } from "@/services/vinculo";

const TEAL = "#0b6b6b";

// Tiles do OpenStreetMap, sem chave nenhuma (o demotiles do MapLibre só
// tem contorno de países, não mostra ruas no zoom 15).
const MAP_STYLE_URL = JSON.stringify({
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
});

const MODELO_LABEL: Record<string, string> = {
  aspenkey_lite: "Aspen Key Lite",
  aspenkey_pro: "Aspen Key Pro",
};

function circuloPoligono(lng: number, lat: number, raioM: number, passos = 64) {
  const coords: [number, number][] = [];
  const dLat = raioM / 111320;
  const dLng = raioM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= passos; i++) {
    const a = (i / passos) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [coords] } };
}

type DeviceApi = { id: string; name: string };

export default function AspenKeyDetalhe() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, t } = useI18n();
  const tr = (k: string) => t(k as any);
  const { estado: perm } = usePermissoesAspen();
  const [calibrando, setCalibrando] = useState(false);
  const [focado, setFocado] = useState(true);
  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => setFocado(true), 800);
      return () => {
        clearTimeout(timer);
        setFocado(false);
      };
    }, []),
  );
  const autoVinculoTentado = useRef(false);

  const [chave, setChave] = useState<AspenKeyPareada | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizandoLocal, setAtualizandoLocal] = useState(false);
  const [mostrarVinculo, setMostrarVinculo] = useState(false);
  const [devicesApi, setDevicesApi] = useState<DeviceApi[]>([]);
  const [carregandoApi, setCarregandoApi] = useState(false);
  const [erroApi, setErroApi] = useState<string | null>(null);

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function carregar(comSpinner = true) {
    if (comSpinner) setCarregando(true);
    const lista = await listarAspenKeysPareadas();
    setChave(lista.find((k) => k.id === id) ?? null);
    setCarregando(false);
  }

  // Rastreio em primeiro plano: só roda com esta tela aberta (demonstração, sem BLE em segundo plano).
  const rastreio = useRastreioAspenKey(chave, chave?.modelo === "aspenkey_lite" && perm.pronto && focado, () => carregar(false));

  useEffect(() => {
    if (!chave || chave.modelo !== "aspenkey_lite" || chave.apiDeviceId || autoVinculoTentado.current) return;
    autoVinculoTentado.current = true;
    vincularAutomatico(chave.id).then((r) => {
      if (r.status === "vinculado") {
        carregar(false);
        return;
      }
      if (r.status === "escolher") setDevicesApi(r.opcoes);
      if (r.status === "nenhuma") setDevicesApi([]);
      if (r.status === "erro") setErroApi(tr("vincFalhou"));
      setMostrarVinculo(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave?.id, chave?.apiDeviceId]);

  async function abrirVinculo() {
    setMostrarVinculo(true);
    setCarregandoApi(true);
    setErroApi(null);
    try {
      setDevicesApi(await listarLitesDaConta());
    } catch {
      setErroApi(tr("vincFalhou"));
    } finally {
      setCarregandoApi(false);
    }
  }

  async function escolherApiDevice(apiId: string | null) {
    if (!chave) return;
    await vincularApiDevice(chave.id, apiId);
    setMostrarVinculo(false);
    await carregar(false);
  }

  async function marcarComoPerto() {
    if (!chave) return;
    const faltaLoc = perm.falta.filter((f) => f === "localizacao" || f === "gpsDesligado");
    if (faltaLoc.length > 0) {
      Alert.alert(tr("permAvisoTitulo"), faltaLoc.map((f) => tr(`perm_${f}`)).join("\n"));
      return;
    }
    setAtualizandoLocal(true);
    try {
      const posicao = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const accuracy = Math.round(Math.min(10000, Math.max(0, posicao.coords.accuracy ?? 0)) * 10) / 10;
      await atualizarLocalizacaoAspenKey(chave.id, {
        lat: posicao.coords.latitude,
        lng: posicao.coords.longitude,
        precisao: accuracy,
        timestamp: new Date().toISOString(),
      });
      if (!chave.apiDeviceId) {
        Alert.alert(tr("success"), tr("manualLocal"));
      } else {
        try {
          await api.post(`/devices/${chave.apiDeviceId}/location`, {
            lat: posicao.coords.latitude,
            lng: posicao.coords.longitude,
            accuracy,
            origin: "phone_manual",
          });
          Alert.alert(tr("success"), tr("manualOk"));
        } catch (e: any) {
          const c = classificarErroEnvio(e);
          Alert.alert(tr("error"), `${tr(chaveErroEnvio(c.codigo))}${c.detalhe ? `\n${c.detalhe}` : ""}`);
        }
      }
      await carregar(false);
    } catch {
      Alert.alert("Erro", "Não foi possível obter sua localização atual.");
    } finally {
      setAtualizandoLocal(false);
    }
  }

  function calibrar() {
    Alert.alert(tr("calibrarBtn"), tr("calibrarMsg"), [
      { text: tr("cancel"), style: "cancel" },
      {
        text: tr("confirm"),
        onPress: async () => {
          setCalibrando(true);
          const valor = await rastreio.calibrar();
          setCalibrando(false);
          if (valor == null) Alert.alert(tr("error"), tr("calibrarFalha"));
          else Alert.alert(tr("success"), tr("calibrarOk").replace("{valor}", String(Math.round(valor))));
        },
      },
    ]);
  }

  async function restaurarPadraoCalibracao() {
    await salvarRssiRef(null);
    Alert.alert(tr("success"), tr("calibrarPadrao"));
  }

  function confirmarRemocao() {
    Alert.alert(
      "Remover Aspen Key",
      "Isso remove o pareamento deste aparelho com essa Aspen Key. Você pode parear de novo depois.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Remover", style: "destructive", onPress: async () => {
            if (!chave) return;
            await removerAspenKey(chave.id);
            router.back();
          },
        },
      ],
    );
  }

  if (carregando) {
    return (
      <View style={[styles.loadingWrap, { backgroundColor: colors.bg }]}>
        <ActivityIndicator color={TEAL} size="large" />
      </View>
    );
  }

  if (!chave) {
    return (
      <View style={[styles.loadingWrap, { backgroundColor: colors.bg }]}>
        <Text style={{ color: colors.textSec }}>Aspen Key não encontrada.</Text>
      </View>
    );
  }

  const status = calcularStatus(chave.ultimaLocalizacao);
  const st = STATUS_INFO[status];
  const ehLite = chave.modelo === "aspenkey_lite";
  const faltaPerm = perm.falta.includes("localizacao") || perm.falta.includes("bluetoothPermissao");
  const tituloRastreio = faltaPerm
    ? tr("rastSemPerm")
    : perm.falta.includes("bluetoothDesligado")
      ? tr("rastBtOff")
      : perm.falta.includes("gpsDesligado")
        ? tr("perm_gpsDesligado")
        : rastreio.visivelAgora
          ? `${tr("rastVista")} · ${textoVisto(rastreio.ultimaVisaoEm, rastreio.agora)}`
          : rastreio.ultimaVisaoEm
            ? textoVisto(rastreio.ultimaVisaoEm, rastreio.agora)
            : tr("rastProcurando");
  const envio = rastreio.ultimoEnvio;
  const textoEnvio = !envio
    ? tr("rastAindaNao")
    : envio.ok
      ? tr("rastEnviadoEm").replace("{hora}", new Date(envio.em).toLocaleTimeString("pt-BR"))
      : `${tr("rastEnvioFalhou")}: ${tr(chaveErroEnvio(envio.codigo ?? "outro"))}${envio.detalhe ? ` (${envio.detalhe})` : ""}`;

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={[styles.btnVoltar, { backgroundColor: colors.inputBg }]} onPress={() => router.back()}>
          <Ionicons name="arrow-back-outline" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitulo, { color: colors.text }]} numberOfLines={1}>{chave.nome}</Text>
        <TouchableOpacity style={[styles.btnVoltar, { backgroundColor: colors.inputBg }]} onPress={confirmarRemocao}>
          <Ionicons name="trash-outline" size={18} color="#ef4444" />
        </TouchableOpacity>
      </View>

      <View style={styles.infoRow}>
        <View style={styles.modeloBadge}>
          <Text style={styles.modeloBadgeText}>{MODELO_LABEL[chave.modelo] ?? chave.modelo}</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: st.fundo }]}>
          <View style={[styles.statusDot, { backgroundColor: st.cor }]} />
          <Text style={[styles.statusText, { color: st.cor }]}>{st.label}</Text>
        </View>
      </View>

      {ehLite && (
        <View style={[styles.liveCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.liveLinha}>
            <View style={[styles.liveDot, { backgroundColor: rastreio.visivelAgora ? "#16a34a" : "#94a3b8" }]} />
            <Text style={[styles.liveTitulo, { color: colors.text }]}>{tituloRastreio}</Text>
          </View>
          {rastreio.visivelAgora && rastreio.rssiAtual != null && rastreio.distanciaM != null && (
            <Text style={[styles.liveDist, { color: TEAL }]}>
              {`${rastreio.rssiAtual} dBm · ~${Math.round(rastreio.distanciaM)} m · ${tr(faixaDistancia(rastreio.distanciaM))}`}
            </Text>
          )}
          <Text style={[styles.liveSub, { color: envio && !envio.ok ? "#ef4444" : colors.textMuted }]}>{textoEnvio}</Text>
          {rastreio.erroScan && <Text style={styles.liveErro}>{rastreio.erroScan}</Text>}

          <View style={styles.vinculoLinha}>
            <Ionicons name={chave.apiDeviceId ? "cloud-done-outline" : "cloud-offline-outline"} size={16} color={chave.apiDeviceId ? TEAL : colors.textMuted} />
            <Text style={[styles.vinculoTexto, { color: colors.textSec }]}>
              {chave.apiDeviceId ? "Vinculada à sua conta Aspen Core" : "Não vinculada à conta Aspen Core"}
            </Text>
            <TouchableOpacity onPress={abrirVinculo}>
              <Text style={styles.vinculoAcao}>{chave.apiDeviceId ? "Trocar" : "Vincular"}</Text>
            </TouchableOpacity>
          </View>
          {mostrarVinculo && (
            <View style={styles.vinculoLista}>
              {carregandoApi ? (
                <ActivityIndicator color={TEAL} />
              ) : erroApi ? (
                <>
                  <Text style={styles.liveErro}>{erroApi}</Text>
                  <TouchableOpacity onPress={abrirVinculo}>
                    <Text style={styles.vinculoAcao}>{tr("vincTentar")}</Text>
                  </TouchableOpacity>
                </>
              ) : devicesApi.length === 0 ? (
                <Text style={[styles.liveSub, { color: colors.textMuted }]}>{tr("vincNenhuma")}</Text>
              ) : (
                <>
                  <Text style={[styles.liveSub, { color: colors.textMuted }]}>{tr("vincEscolha")}</Text>
                  {devicesApi.map((d) => (
                    <TouchableOpacity key={d.id} style={[styles.vinculoItem, { borderColor: colors.border }]} onPress={() => escolherApiDevice(d.id)}>
                      <Text style={[styles.vinculoItemTexto, { color: colors.text }]}>{d.name}</Text>
                    </TouchableOpacity>
                  ))}
                </>
              )}
              {chave.apiDeviceId && (
                <TouchableOpacity onPress={() => escolherApiDevice(null)}>
                  <Text style={styles.vinculoDesvincular}>Desvincular</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setMostrarVinculo(false)}>
                <Text style={[styles.vinculoDesvincular, { color: colors.textSec }]}>{tr("close")}</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.vinculoLinha}>
            <Ionicons name="speedometer-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.vinculoTexto, { color: colors.textSec }]}>{tr("calibrarBtn")}</Text>
            <TouchableOpacity onPress={calibrar} disabled={calibrando || !rastreio.visivelAgora}>
              <Text style={[styles.vinculoAcao, (calibrando || !rastreio.visivelAgora) && { opacity: 0.4 }]}>
                {calibrando ? "…" : tr("confirm")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={restaurarPadraoCalibracao}>
              <Text style={[styles.vinculoAcao, { color: colors.textMuted }]}>{tr("calibrarPadrao")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {chave.ultimaLocalizacao ? (
        <>
          <View style={styles.mapaWrap}>
            <MapLibreGL.MapView style={styles.mapa} mapStyle={MAP_STYLE_URL} logoEnabled={false}>
              <MapLibreGL.Camera
                zoomLevel={15}
                centerCoordinate={[chave.ultimaLocalizacao.lng, chave.ultimaLocalizacao.lat]}
              />
              {chave.ultimaLocalizacao.precisao != null && (
                <MapLibreGL.ShapeSource
                  id="precisao"
                  shape={circuloPoligono(chave.ultimaLocalizacao.lng, chave.ultimaLocalizacao.lat, chave.ultimaLocalizacao.precisao)}
                >
                  <MapLibreGL.FillLayer id="precisao-fill" style={{ fillColor: TEAL, fillOpacity: 0.15 }} />
                  <MapLibreGL.LineLayer id="precisao-line" style={{ lineColor: TEAL, lineWidth: 1.5, lineOpacity: 0.7 }} />
                </MapLibreGL.ShapeSource>
              )}
              <MapLibreGL.PointAnnotation
                id="ultima-localizacao"
                coordinate={[chave.ultimaLocalizacao.lng, chave.ultimaLocalizacao.lat]}
              >
                <View style={styles.marcador}>
                  <Ionicons name="key" size={16} color="white" />
                </View>
              </MapLibreGL.PointAnnotation>
            </MapLibreGL.MapView>
          </View>
          <View style={styles.detalhesLocal}>
            <Text style={[styles.detalheLabel, { color: colors.textMuted }]}>Latitude / Longitude</Text>
            <Text style={[styles.detalheValor, { color: colors.text }]}>
              {chave.ultimaLocalizacao.lat.toFixed(6)}, {chave.ultimaLocalizacao.lng.toFixed(6)}
            </Text>
            {chave.ultimaLocalizacao.precisao != null && (
              <Text style={[styles.detalheSub, { color: colors.textMuted }]}>
                Precisão aproximada: {Math.round(chave.ultimaLocalizacao.precisao)} m
              </Text>
            )}
          </View>
        </>
      ) : (
        <View style={[styles.emptyMapa, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="location-outline" size={32} color={colors.textMuted} />
          <Text style={[styles.emptyMapaTexto, { color: colors.textMuted }]}>Ainda sem localização registrada.</Text>
        </View>
      )}

      {ehLite && (
        <TouchableOpacity style={styles.btnPerto} onPress={marcarComoPerto} disabled={atualizandoLocal}>
          {atualizandoLocal
            ? <ActivityIndicator color="white" size="small" />
            : (
              <>
                <Ionicons name="location" size={18} color="white" />
                <Text style={styles.btnPertoText}>Estou perto da minha Aspen Key agora</Text>
              </>
            )}
        </TouchableOpacity>
      )}
      {ehLite && (
        <TouchableOpacity
          style={[styles.btnPerto, { backgroundColor: "#1d4ed8", marginTop: 10 }]}
          onPress={() => router.push({ pathname: "/radar" as any, params: { id: chave.id } })}
        >
          <Ionicons name="radio-outline" size={18} color="white" />
          <Text style={styles.btnPertoText}>Procurar minha chave</Text>
        </TouchableOpacity>
      )}
      {ehLite && (
        <TouchableOpacity
          style={[styles.btnPerto, { backgroundColor: "#0f766e", marginTop: 10 }]}
          onPress={() => router.push("/confirmar-presenca" as any)}
        >
          <Ionicons name="wifi-outline" size={18} color="white" />
          <Text style={styles.btnPertoText}>Confirmar presença (NFC)</Text>
        </TouchableOpacity>
      )}
      {ehLite && (
        <Text style={[styles.avisoLite, { color: colors.textMuted }]}>{tr("avisoLiteRodape")}</Text>
      )}

      <AvisoPermissoes estado={perm} />

      <View style={{ height: 32 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 56, paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 0.5, gap: 10 },
  btnVoltar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerTitulo: { fontSize: 16, fontWeight: "700", flex: 1, textAlign: "center" },
  infoRow: { flexDirection: "row", gap: 10, padding: 16 },
  modeloBadge: { backgroundColor: "#f1f5f9", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  modeloBadgeText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 11, fontWeight: "700" },
  mapaWrap: { marginHorizontal: 16, borderRadius: 14, overflow: "hidden", height: 240 },
  mapa: { flex: 1 },
  marcador: { width: 32, height: 32, borderRadius: 16, backgroundColor: TEAL, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "white" },
  detalhesLocal: { padding: 16 },
  detalheLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5, marginBottom: 4 },
  detalheValor: { fontSize: 15, fontWeight: "600", marginBottom: 4 },
  detalheSub: { fontSize: 12 },
  emptyMapa: { marginHorizontal: 16, borderRadius: 14, borderWidth: 0.5, alignItems: "center", padding: 40, gap: 8 },
  emptyMapaTexto: { fontSize: 13 },
  btnPerto: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: TEAL, marginHorizontal: 16, marginTop: 20, borderRadius: 12, paddingVertical: 15 },
  btnPertoText: { color: "white", fontWeight: "700", fontSize: 14 },
  liveCard: { marginHorizontal: 16, marginBottom: 14, borderRadius: 14, borderWidth: 0.5, padding: 14, gap: 8 },
  liveLinha: { flexDirection: "row", alignItems: "center", gap: 8 },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  liveTitulo: { fontSize: 15, fontWeight: "700", flex: 1 },
  liveDist: { fontSize: 15, fontWeight: "700" },
  liveSub: { fontSize: 12, lineHeight: 17 },
  liveErro: { color: "#ef4444", fontSize: 12 },
  vinculoLinha: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  vinculoTexto: { fontSize: 12, flex: 1 },
  vinculoAcao: { color: TEAL, fontWeight: "700", fontSize: 12 },
  vinculoLista: { gap: 8, marginTop: 4 },
  vinculoItem: { borderWidth: 1, borderRadius: 10, padding: 12 },
  vinculoItemTexto: { fontSize: 14, fontWeight: "600" },
  vinculoDesvincular: { color: "#ef4444", fontSize: 12, fontWeight: "600", textAlign: "center", paddingVertical: 4 },
  avisoLite: { fontSize: 11, textAlign: "center", marginHorizontal: 24, marginTop: 10, lineHeight: 16 },
});