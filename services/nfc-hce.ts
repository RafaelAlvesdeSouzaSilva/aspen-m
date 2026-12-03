import { Platform } from "react-native";
import NfcManager from "react-native-nfc-manager";
import { HCESession, NFCTagType4, NFCTagType4NDEFContentType } from "react-native-hce";

export const AID_HCE = "D2760000850101";

const CONTEUDO = "ASPEN-PRESENCA";
const IGNORAR_INICIO_MS = 800;

export type EventoHCE = "connected" | "read";
export type ErroHCE = "naoSuportado" | "nfcDesligado" | "falha";
export type ResultadoHCE = { ok: true } | { ok: false; erro: ErroHCE };

let sessao: HCESession | null = null;
let ouvintesRegistrados = false;
let destino: ((evento: EventoHCE) => void) | null = null;
let ignorarAte = 0;
let token = 0;

function registrarOuvintes(s: HCESession) {
  if (ouvintesRegistrados) return;
  ouvintesRegistrados = true;
  const encaminhar = (evento: EventoHCE) => () => {
    if (Date.now() < ignorarAte) return;
    destino?.(evento);
  };
  s.on(HCESession.Events.HCE_STATE_CONNECTED, encaminhar("connected"));
  s.on(HCESession.Events.HCE_STATE_READ, encaminhar("read"));
}

export async function estaSuportado(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  try {
    await NfcManager.start().catch(() => {});
    return await NfcManager.isSupported();
  } catch {
    return false;
  }
}

export async function nfcLigado(): Promise<boolean> {
  try {
    return await NfcManager.isEnabled();
  } catch {
    return false;
  }
}

export function abrirConfiguracoesNfc(): void {
  NfcManager.goToNfcSetting().catch(() => {});
}

export async function iniciarSessaoHCE(aoLer?: (evento: EventoHCE) => void): Promise<ResultadoHCE> {
  const meu = ++token;
  destino = null;
  if (!(await estaSuportado())) return { ok: false, erro: "naoSuportado" };
  if (!(await nfcLigado())) return { ok: false, erro: "nfcDesligado" };
  if (meu !== token) return { ok: false, erro: "falha" };
  try {
    const tag = new NFCTagType4({
      type: NFCTagType4NDEFContentType.Text,
      content: CONTEUDO,
      writable: false,
    });
    const s = await HCESession.getInstance();
    await s.setApplication(tag);
    if (meu !== token) return { ok: false, erro: "falha" };
    await s.setEnabled(true);
    if (meu !== token) {
      await s.setEnabled(false).catch(() => {});
      return { ok: false, erro: "falha" };
    }
    sessao = s;
    registrarOuvintes(s);
    ignorarAte = Date.now() + IGNORAR_INICIO_MS;
    destino = aoLer ?? null;
    return { ok: true };
  } catch {
    return { ok: false, erro: "falha" };
  }
}

export async function pararSessaoHCE(): Promise<void> {
  token += 1;
  destino = null;
  const s = sessao;
  sessao = null;
  try {
    await s?.setEnabled(false);
  } catch {}
}
