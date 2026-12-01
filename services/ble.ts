import { useEffect, useRef, useState } from "react";
import { BleManager, Device, State as BleState } from "react-native-ble-plx";

// Mesmo UUID de serviço anunciado pelo firmware da Aspen Key (ESP32-S3),
// confirmado com nRF Connect. Sem GATT, sem troca de dados — só presença.
export const ASPEN_KEY_SERVICE_UUID = "4b544159-4153-5045-4e4b-455931000001";

// Uma única instância do BleManager para o app inteiro — criar mais de uma
// duplica listeners nativos e desperdiça bateria.
let bleManagerSingleton: BleManager | null = null;
export function getBleManager(): BleManager {
  if (!bleManagerSingleton) bleManagerSingleton = new BleManager();
  return bleManagerSingleton;
}

export type AspenKeyEncontrada = {
  id: string; // MAC address (Android) ou UUID (iOS)
  nome: string;
  rssi: number | null;
};

/**
 * Hook de scan de Aspen Keys por perto. As permissões são pedidas uma vez em services/permissoes.ts; aqui só checa
 * se o Bluetooth do aparelho está ligado, e limpar o scan automaticamente
 * ao desmontar a tela (scan sem parar dreno bateria e vaza listener nativo).
 */
export function useScanAspenKeys() {
  const [escaneando, setEscaneando] = useState(false);
  const [encontradas, setEncontradas] = useState<AspenKeyEncontrada[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const managerRef = useRef(getBleManager());

  function iniciar() {
    setErro(null);
    setEncontradas([]);
    managerRef.current.stopDeviceScan();

    managerRef.current.state().then((estado) => {
      if (estado !== BleState.PoweredOn) {
        setErro(
          estado === BleState.PoweredOff
            ? "O Bluetooth está desligado. Ative-o para procurar sua Aspen Key."
            : "Bluetooth indisponível ou sem permissão neste aparelho no momento.",
        );
        return;
      }

      setEscaneando(true);
      managerRef.current.startDeviceScan(
        [ASPEN_KEY_SERVICE_UUID],
        { allowDuplicates: true },
        (erroScan, device) => {
          if (erroScan) {
            setErro(erroScan.message ?? "Erro ao escanear dispositivos Bluetooth.");
            setEscaneando(false);
            return;
          }
          if (!device) return;
          setEncontradas((prev) => {
            if (prev.some((d) => d.id === device.id)) {
              return prev.map((d) => (d.id === device.id ? { ...d, rssi: device.rssi } : d));
            }
            return [...prev, { id: device.id, nome: device.name ?? "Aspen Key", rssi: device.rssi }];
          });
        },
      );
    });
  }

  function parar() {
    managerRef.current.stopDeviceScan();
    setEscaneando(false);
  }

  useEffect(() => {
    return () => {
      managerRef.current.stopDeviceScan();
    };
  }, []);

  return { escaneando, encontradas, erro, iniciar, parar };
}