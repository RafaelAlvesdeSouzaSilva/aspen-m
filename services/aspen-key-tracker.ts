import { useCallback, useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import api from "@/services/api";
import { auth } from "@/services/firebase";
import { ASPEN_KEY_SERVICE_UUID, getBleManager } from "@/services/ble";
import { atualizarLocalizacaoAspenKey, type AspenKeyPareada } from "@/services/aspen-keys-local";

export const INTERVALO_ENVIO_MS = 8_000;
export const INTERVALO_MIN_MUDANCA_MS = 3_000;
export const LIMITE_SEM_VER_MS = 10_000;
export const RSSI_REF_PADRAO = -59;
const CHAVE_RSSI_REF = "aspen_rssi_ref_1m";
const EXPOENTE_PERDA = 2.5;
const JANELA_LEITURAS = 5;
const ALFA_EMA = 0.3;
const SALTO_MAX_DB = 15;
const AMOSTRAS_CALIBRACAO = 30;
const TAG_KEEP_AWAKE = "aspen-rastreio";

let rssiRef = RSSI_REF_PADRAO;

export async function carregarRssiRef(): Promise<number> {
  const bruto = await AsyncStorage.getItem(CHAVE_RSSI_REF);
  const n = bruto != null ? Number(bruto) : NaN;
  rssiRef = Number.isFinite(n) ? n : RSSI_REF_PADRAO;
  return rssiRef;
}

export async function salvarRssiRef(valor: number | null): Promise<void> {
  if (valor == null) {
    await AsyncStorage.removeItem(CHAVE_RSSI_REF);
    rssiRef = RSSI_REF_PADRAO;
    return;
  }
  await AsyncStorage.setItem(CHAVE_RSSI_REF, String(valor));
  rssiRef = valor;
}

export function estimarDistanciaM(rssi: number): number {
  return Math.pow(10, (rssiRef - rssi) / (10 * EXPOENTE_PERDA));
}

export function distanciaDeRssi(rssiMedio: number): number {
  return Math.min(30, Math.max(0.3, estimarDistanciaM(rssiMedio)));
}

export type Proximidade = "muito_perto" | "perto" | "medio" | "longe";

export function proximidadeDeRssi(rssiMedio: number): Proximidade {
  if (rssiMedio >= -55) return "muito_perto";
  if (rssiMedio >= -70) return "perto";
  if (rssiMedio >= -85) return "medio";
  return "longe";
}

export type Tendencia = "esquentando" | "esfriando" | "estavel";

async function obterPosicao(): Promise<Location.LocationObject> {
  const tentar = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  const limite = new Promise<null>((r) => setTimeout(() => r(null), 7000));
  const pos = await Promise.race([tentar, limite]);
  if (pos) return pos;
  const ultima = await Location.getLastKnownPositionAsync();
  if (ultima) return ultima;
  throw new Error("sem gps");
}

export function faixaDistancia(m: number): "distMuitoPerto" | "distPerto" | "distLonge" {
  if (m <= 1.5) return "distMuitoPerto";
  if (m <= 5) return "distPerto";
  return "distLonge";
}

export function textoVisto(ultimaVisaoEm: number | null, agora: number): string {
  if (!ultimaVisaoEm) return "Ainda não vista";
  const seg = Math.floor((agora - ultimaVisaoEm) / 1000);
  if (seg < 10) return "Vista agora";
  if (seg < 60) return `Vista há ${seg} s`;
  return `Vista há ${Math.floor(seg / 60)} min`;
}

export type CodigoErroEnvio =
  | "sessao" | "proibido" | "naoEncontrado" | "limite" | "invalido"
  | "semConexao" | "gps" | "semVinculo" | "outro";

export type ResultadoEnvio = { em: number; ok: boolean; codigo?: CodigoErroEnvio; detalhe?: string };

export function classificarErroEnvio(e: any): { codigo: CodigoErroEnvio; detalhe?: string } {
  if (!e?.response) return { codigo: "semConexao" };
  const st = e.response.status;
  const msg = e.response.data?.message;
  if (st === 401) return { codigo: "sessao" };
  if (st === 403) return { codigo: "proibido", detalhe: msg };
  if (st === 404) return { codigo: "naoEncontrado" };
  if (st === 429) return { codigo: "limite" };
  if (st === 400) return { codigo: "invalido", detalhe: msg };
  return { codigo: "outro", detalhe: `HTTP ${st}` };
}

export function chaveErroEnvio(c: CodigoErroEnvio): string {
  const mapa: Record<CodigoErroEnvio, string> = {
    sessao: "errSessao", proibido: "errProibido", naoEncontrado: "errNaoEncontrado", limite: "errLimite",
    invalido: "errInvalido", semConexao: "errSemConexao", gps: "errGps", semVinculo: "errSemVinculo", outro: "errOutro",
  };
  return mapa[c];
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useRastreioAspenKey(chave: AspenKeyPareada | null, ativo: boolean, aoAtualizar: () => void) {
  const [ultimaVisaoEm, setUltimaVisaoEm] = useState<number | null>(null);
  const [rssiAtual, setRssiAtual] = useState<number | null>(null);
  const [rssiMedio, setRssiMedio] = useState<number | null>(null);
  const [distanciaM, setDistanciaM] = useState<number | null>(null);
  const [proximidade, setProximidade] = useState<Proximidade | null>(null);
  const [tendencia, setTendencia] = useState<Tendencia | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [erroScan, setErroScan] = useState<string | null>(null);
  const [ultimoEnvio, setUltimoEnvio] = useState<ResultadoEnvio | null>(null);

  const aceitas = useRef<number[]>([]);
  const emaRef = useRef<number | null>(null);
  const foraConsec = useRef(0);
  const rssiBrutoRef = useRef<number | null>(null);
  const amostras = useRef<{ t: number; r: number }[]>([]);
  const faixaEnviada = useRef<Proximidade | null>(null);
  const faixaAtual = useRef<Proximidade | null>(null);
  const forcarEnvio = useRef(false);
  const amostrasCalibracao = useRef<number[] | null>(null);
  const ultimaVisaoRef = useRef(0);
  const ultimoEnvioEm = useRef(0);
  const enviando = useRef(false);
  const chaveRef = useRef(chave);
  chaveRef.current = chave;
  const aoAtualizarRef = useRef(aoAtualizar);
  aoAtualizarRef.current = aoAtualizar;

  const enviar = useCallback(async () => {
    const k = chaveRef.current;
    if (!k || enviando.current) return;
    enviando.current = true;
    ultimoEnvioEm.current = Date.now();
    try {
      let pos: Location.LocationObject;
      try {
        pos = await obterPosicao();
      } catch {
        setUltimoEnvio({ em: Date.now(), ok: false, codigo: "gps" });
        return;
      }

      const ema = emaRef.current ?? rssiBrutoRef.current ?? -70;
      const dist = distanciaDeRssi(ema);
      const gpsAcc = Math.round(Math.min(10000, Math.max(0, pos.coords.accuracy ?? 0)) * 10) / 10;
      const accuracy = Math.round(Math.min(10000, Math.max(gpsAcc, dist)) * 10) / 10;
      const rssi = Math.max(-127, Math.min(0, Math.round(rssiBrutoRef.current ?? ema)));
      const faixa = proximidadeDeRssi(ema);
      faixaEnviada.current = faixa;
      forcarEnvio.current = false;

      await atualizarLocalizacaoAspenKey(k.id, {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        precisao: accuracy,
        timestamp: new Date().toISOString(),
      });

      if (!k.apiDeviceId) {
        setUltimoEnvio({ em: Date.now(), ok: false, codigo: "semVinculo" });
        aoAtualizarRef.current();
        return;
      }

      const distRound = Math.round(dist * 10) / 10;
      const corpo = {
        source: "mobile_app",
        observer_id: auth.currentUser?.uid ?? null,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy,
        accuracy_m: gpsAcc,
        rssi,
        rssi_avg: Math.round(ema * 10) / 10,
        est_distance_m: distRound,
        distance_m_est: distRound,
        proximity: faixa,
        seen_at: new Date(ultimaVisaoRef.current || Date.now()).toISOString(),
      };

      for (let tentativa = 0; ; tentativa++) {
        try {
          await api.post(`/devices/${k.apiDeviceId}/location`, corpo);
          setUltimoEnvio({ em: Date.now(), ok: true });
          break;
        } catch (e: any) {
          const c = classificarErroEnvio(e);
          const transitorio = c.codigo === "semConexao" || (e?.response?.status ?? 0) >= 500;
          if (transitorio && tentativa === 0) {
            await esperar(2500);
            continue;
          }
          setUltimoEnvio({ em: Date.now(), ok: false, ...c });
          break;
        }
      }
      aoAtualizarRef.current();
    } finally {
      enviando.current = false;
    }
  }, []);

  useEffect(() => {
    if (!ativo) return;
    activateKeepAwakeAsync(TAG_KEEP_AWAKE).catch(() => {});
    return () => {
      deactivateKeepAwake(TAG_KEEP_AWAKE).catch(() => {});
    };
  }, [ativo]);

  useEffect(() => {
    carregarRssiRef().catch(() => {});
  }, []);

  useEffect(() => {
    if (!ativo || !chave) return;
    const alvo = chave.id;
    const manager = getBleManager();
    aceitas.current = [];
    emaRef.current = null;
    foraConsec.current = 0;
    rssiBrutoRef.current = null;
    amostras.current = [];
    faixaEnviada.current = null;
    faixaAtual.current = null;
    ultimaVisaoRef.current = 0;
    setErroScan(null);

    api.get("/devices").catch(() => {});

    manager.startDeviceScan([ASPEN_KEY_SERVICE_UUID], { allowDuplicates: true }, (e, device) => {
      if (e) {
        setErroScan(e.message ?? "Erro ao escanear Bluetooth.");
        return;
      }
      if (!device || device.id !== alvo) return;
      ultimaVisaoRef.current = Date.now();
      setUltimaVisaoEm(ultimaVisaoRef.current);
      const r = device.rssi;
      if (r == null) return;
      amostrasCalibracao.current?.push(r);
      rssiBrutoRef.current = r;
      setRssiAtual(r);

      if (emaRef.current != null && Math.abs(r - emaRef.current) > SALTO_MAX_DB) {
        foraConsec.current += 1;
        if (foraConsec.current < 3) return;
        aceitas.current = [];
      }
      foraConsec.current = 0;
      aceitas.current = [...aceitas.current, r].slice(-JANELA_LEITURAS);
      let emaNova = aceitas.current[0];
      for (let i = 1; i < aceitas.current.length; i++) emaNova = ALFA_EMA * aceitas.current[i] + (1 - ALFA_EMA) * emaNova;
      emaRef.current = emaNova;
      amostras.current = [...amostras.current, { t: Date.now(), r }].filter((x) => Date.now() - x.t <= 8000);

      const faixa = proximidadeDeRssi(emaNova);
      if (faixaAtual.current && faixa !== faixaAtual.current) forcarEnvio.current = true;
      faixaAtual.current = faixa;
      setRssiMedio(Math.round(emaNova * 10) / 10);
      setDistanciaM(distanciaDeRssi(emaNova));
      setProximidade(faixa);
    });

    const timer = setInterval(() => {
      const t = Date.now();
      setAgora(t);
      const visivel = ultimaVisaoRef.current > 0 && t - ultimaVisaoRef.current <= LIMITE_SEM_VER_MS;
      const desdeEnvio = t - ultimoEnvioEm.current;
      if (visivel && (desdeEnvio >= INTERVALO_ENVIO_MS || (forcarEnvio.current && desdeEnvio >= INTERVALO_MIN_MUDANCA_MS))) enviar();

      const recentes = amostras.current.filter((x) => t - x.t <= 3000).map((x) => x.r);
      const anteriores = amostras.current.filter((x) => t - x.t > 3000 && t - x.t <= 6000).map((x) => x.r);
      if (visivel && recentes.length >= 2 && anteriores.length >= 2) {
        const media = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
        const dif = media(recentes) - media(anteriores);
        setTendencia(dif >= 1.5 ? "esquentando" : dif <= -1.5 ? "esfriando" : "estavel");
      } else if (!visivel) {
        setTendencia(null);
      }
    }, 1000);

    return () => {
      clearInterval(timer);
      manager.stopDeviceScan();
    };
  }, [ativo, chave?.id, enviar]);

  const calibrar = useCallback(
    () =>
      new Promise<number | null>((resolve) => {
        amostrasCalibracao.current = [];
        const inicio = Date.now();
        const timer = setInterval(async () => {
          const a = amostrasCalibracao.current ?? [];
          if (a.length >= AMOSTRAS_CALIBRACAO || Date.now() - inicio > 25_000) {
            clearInterval(timer);
            amostrasCalibracao.current = null;
            if (a.length < 10) {
              resolve(null);
              return;
            }
            const media = a.reduce((x, y) => x + y, 0) / a.length;
            await salvarRssiRef(Math.round(media * 10) / 10);
            resolve(media);
          }
        }, 300);
      }),
    [],
  );

  const visivelAgora = ultimaVisaoEm != null && agora - ultimaVisaoEm <= LIMITE_SEM_VER_MS;

  return {
    ultimaVisaoEm, rssiAtual, rssiMedio, distanciaM, proximidade, tendencia, agora, erroScan, visivelAgora, ultimoEnvio, calibrar,
  };
}