import { useCallback, useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import { State as BleState } from "react-native-ble-plx";
import api from "@/services/api";
import { ASPEN_KEY_SERVICE_UUID, getBleManager, pedirPermissoesBluetooth } from "@/services/ble";
import { atualizarLocalizacaoAspenKey, type AspenKeyPareada } from "@/services/aspen-keys-local";

export const INTERVALO_ENVIO_MS = 15_000;
export const LIMITE_SEM_VER_MS = 30_000;
const RSSI_REF_1M = -59;
const EXPOENTE_PERDA = 2.5;
const JANELA_LEITURAS = 5;

export function estimarDistanciaM(rssi: number): number {
  return Math.pow(10, (RSSI_REF_1M - rssi) / (10 * EXPOENTE_PERDA));
}

export function distanciaSuavizadaM(rssis: number[]): number | null {
  const ultimas = rssis.slice(-JANELA_LEITURAS);
  if (ultimas.length === 0) return null;
  const media = ultimas.reduce((a, b) => a + b, 0) / ultimas.length;
  return Math.min(50, Math.max(1, estimarDistanciaM(media)));
}

export function textoVisto(ultimaVisaoEm: number | null, agora: number): string {
  if (!ultimaVisaoEm) return "Ainda não vista";
  const seg = Math.floor((agora - ultimaVisaoEm) / 1000);
  if (seg < 10) return "Vista agora";
  if (seg < 60) return `Vista há ${seg} s`;
  return `Vista há ${Math.floor(seg / 60)} min`;
}

export function useRastreioAspenKey(chave: AspenKeyPareada | null, ativo: boolean, aoAtualizar: () => void) {
  const [ultimaVisaoEm, setUltimaVisaoEm] = useState<number | null>(null);
  const [distanciaM, setDistanciaM] = useState<number | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [erro, setErro] = useState<string | null>(null);
  const [sincronizando, setSincronizando] = useState<"ok" | "local" | null>(null);

  const rssis = useRef<number[]>([]);
  const ultimaVisaoRef = useRef(0);
  const ultimoEnvio = useRef(0);
  const enviando = useRef(false);
  const apiIndisponivel = useRef(false);
  const chaveRef = useRef(chave);
  chaveRef.current = chave;
  const aoAtualizarRef = useRef(aoAtualizar);
  aoAtualizarRef.current = aoAtualizar;

  const enviar = useCallback(async () => {
    const k = chaveRef.current;
    if (!k || enviando.current) return;
    enviando.current = true;
    ultimoEnvio.current = Date.now();
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setErro("Permita a localização para registrar onde a chave está.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const dist = distanciaSuavizadaM(rssis.current) ?? 1;
      const accuracy = Math.max(pos.coords.accuracy ?? 0, dist);
      const media = rssis.current.slice(-JANELA_LEITURAS).reduce((a, b) => a + b, 0) / Math.max(1, rssis.current.slice(-JANELA_LEITURAS).length);

      await atualizarLocalizacaoAspenKey(k.id, {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        precisao: accuracy,
        timestamp: new Date().toISOString(),
      });
      setErro(null);
      setSincronizando("local");

      if (k.apiDeviceId && !apiIndisponivel.current) {
        try {
          await api.post(`/devices/${k.apiDeviceId}/location`, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy,
            rssi: Math.round(media),
            est_distance_m: Math.round(dist * 10) / 10,
          });
          setSincronizando("ok");
        } catch (e: any) {
          if (e?.response?.status === 404) apiIndisponivel.current = true;
          else setErro(e?.response?.data?.message ?? "Não foi possível enviar para o Aspen Core.");
        }
      }
      aoAtualizarRef.current();
    } catch {
      setErro("Não foi possível obter a localização do celular.");
    } finally {
      enviando.current = false;
    }
  }, []);

  useEffect(() => {
    if (!ativo || !chave) return;
    const alvo = chave.id;
    const manager = getBleManager();
    rssis.current = [];
    ultimaVisaoRef.current = 0;
    apiIndisponivel.current = false;
    let cancelado = false;

    function iniciarScan() {
      manager.startDeviceScan([ASPEN_KEY_SERVICE_UUID], { allowDuplicates: true }, (e, device) => {
        if (e) {
          setErro(e.message ?? "Erro ao escanear Bluetooth.");
          return;
        }
        if (!device || device.id !== alvo) return;
        if (device.rssi != null) rssis.current.push(device.rssi);
        if (rssis.current.length > 20) rssis.current = rssis.current.slice(-20);
        ultimaVisaoRef.current = Date.now();
        setUltimaVisaoEm(ultimaVisaoRef.current);
        setDistanciaM(distanciaSuavizadaM(rssis.current));
      });
    }

    pedirPermissoesBluetooth().then(async (ok) => {
      if (cancelado) return;
      if (!ok) {
        setErro("Permissão de Bluetooth não concedida.");
        return;
      }
      const estado = await manager.state();
      if (cancelado) return;
      if (estado !== BleState.PoweredOn) {
        setErro("O Bluetooth está desligado. Ative-o para detectar sua Aspen Key.");
        return;
      }
      iniciarScan();
    });

    const timer = setInterval(() => {
      const t = Date.now();
      setAgora(t);
      const visivel = ultimaVisaoRef.current > 0 && t - ultimaVisaoRef.current <= LIMITE_SEM_VER_MS;
      if (visivel && t - ultimoEnvio.current >= INTERVALO_ENVIO_MS) enviar();
    }, 1000);

    return () => {
      cancelado = true;
      clearInterval(timer);
      manager.stopDeviceScan();
    };
  }, [ativo, chave?.id, enviar]);

  const visivelAgora = ultimaVisaoEm != null && agora - ultimaVisaoEm <= LIMITE_SEM_VER_MS;

  return { ultimaVisaoEm, distanciaM, agora, erro, visivelAgora, sincronizando };
}
