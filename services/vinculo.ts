import api from "@/services/api";
import { vincularApiDevice } from "@/services/aspen-keys-local";

export type LiteDaConta = { id: string; name: string };

export async function listarLitesDaConta(): Promise<LiteDaConta[]> {
  const res = await api.get("/devices");
  const lista: any[] = res.data?.data?.devices ?? res.data?.devices ?? (Array.isArray(res.data) ? res.data : []);
  return lista
    .filter((d) => d.kind === "hardware" && d.model === "aspenkey_lite")
    .map((d) => ({ id: String(d.id), name: d.name }));
}

export type ResultadoVinculo =
  | { status: "vinculado"; nome: string }
  | { status: "escolher"; opcoes: LiteDaConta[] }
  | { status: "nenhuma" }
  | { status: "erro" };

export async function vincularAutomatico(chaveId: string): Promise<ResultadoVinculo> {
  try {
    const lites = await listarLitesDaConta();
    if (lites.length === 0) return { status: "nenhuma" };
    if (lites.length === 1) {
      await vincularApiDevice(chaveId, lites[0].id);
      return { status: "vinculado", nome: lites[0].name };
    }
    return { status: "escolher", opcoes: lites };
  } catch {
    return { status: "erro" };
  }
}
