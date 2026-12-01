import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, PermissionsAndroid, Platform } from "react-native";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { State as BleState } from "react-native-ble-plx";
import { getBleManager } from "@/services/ble";

const CHAVE_PEDIDO = "aspen_permissoes_pedidas_v1";

export type Falta = "localizacao" | "bluetoothPermissao" | "bluetoothDesligado" | "gpsDesligado";

export type EstadoPermissoes = {
  verificado: boolean;
  pronto: boolean;
  falta: Falta[];
};

const android12 = () => Platform.OS === "android" && Number(Platform.Version) >= 31;

export async function verificarPermissoes(): Promise<EstadoPermissoes> {
  const falta: Falta[] = [];

  try {
    const loc = await Location.getForegroundPermissionsAsync();
    if (!loc.granted) falta.push("localizacao");
  } catch {
    falta.push("localizacao");
  }

  if (android12()) {
    try {
      const scan = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN);
      const conn = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
      if (!scan || !conn) falta.push("bluetoothPermissao");
    } catch {
      falta.push("bluetoothPermissao");
    }
  }

  try {
    if (!(await Location.hasServicesEnabledAsync())) falta.push("gpsDesligado");
  } catch {}

  try {
    const estado = await getBleManager().state();
    if (estado === BleState.PoweredOff) falta.push("bluetoothDesligado");
    else if (estado === BleState.Unauthorized && !falta.includes("bluetoothPermissao") && !falta.includes("localizacao")) {
      falta.push("bluetoothPermissao");
    }
  } catch {}

  return { verificado: true, pronto: falta.length === 0, falta };
}

export async function pedirPermissoesIniciais(): Promise<EstadoPermissoes> {
  try {
    await Location.requestForegroundPermissionsAsync();
  } catch {}
  if (android12()) {
    try {
      await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      ]);
    } catch {}
  }
  await marcarPedidoPermissoes();
  return verificarPermissoes();
}

export async function jaPediuPermissoes(): Promise<boolean> {
  return (await AsyncStorage.getItem(CHAVE_PEDIDO)) === "1";
}

export async function marcarPedidoPermissoes(): Promise<void> {
  await AsyncStorage.setItem(CHAVE_PEDIDO, "1");
}

export async function abrirAjuste(falta: Falta | undefined): Promise<void> {
  try {
    if (Platform.OS === "android") {
      if (falta === "bluetoothDesligado") {
        await Linking.sendIntent("android.settings.BLUETOOTH_SETTINGS");
        return;
      }
      if (falta === "gpsDesligado") {
        await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
        return;
      }
    }
  } catch {}
  await Linking.openSettings();
}

export function usePermissoesAspen() {
  const [estado, setEstado] = useState<EstadoPermissoes>({ verificado: false, pronto: false, falta: [] });
  const vivo = useRef(true);

  const reverificar = useCallback(async () => {
    const e = await verificarPermissoes();
    if (vivo.current) {
      setEstado((anterior) =>
        anterior.verificado && anterior.pronto === e.pronto && anterior.falta.join() === e.falta.join() ? anterior : e,
      );
    }
    return e;
  }, []);

  useEffect(() => {
    vivo.current = true;
    reverificar();
    const appSub = AppState.addEventListener("change", (s) => {
      if (s === "active") reverificar();
    });
    const bleSub = getBleManager().onStateChange(() => {
      reverificar();
    }, false);
    return () => {
      vivo.current = false;
      appSub.remove();
      bleSub.remove();
    };
  }, [reverificar]);

  useEffect(() => {
    if (!estado.verificado || estado.pronto) return;
    const timer = setInterval(reverificar, 4000);
    return () => clearInterval(timer);
  }, [estado.verificado, estado.pronto, reverificar]);

  return { estado, reverificar };
}
