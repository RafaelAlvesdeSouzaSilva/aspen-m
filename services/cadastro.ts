import { parsePhoneNumberFromString } from "libphonenumber-js";
import api from "@/services/api";

const COMUNS = [
  "password", "senha123", "senha1234", "1234senha", "abcd1234", "12345678", "123456789",
  "qwerty123", "qwertyui", "letmein1", "senha12345", "admin123", "welcome1", "11111111",
  "00000000", "iloveyou", "password1", "12345senha", "monkey12", "dragon12", "football1",
];
const ALFA = "abcdefghijklmnopqrstuvwxyz";
const NUM = "01234567890123456789";

function sequencia(s: string, n: number) {
  const t = s.toLowerCase();
  for (let i = 0; i <= t.length - n; i++) {
    const c = t.slice(i, i + n);
    const r = c.split("").reverse().join("");
    if (ALFA.includes(c) || NUM.includes(c) || ALFA.includes(r) || NUM.includes(r)) return true;
  }
  return false;
}

export function senhaFraca(s: string) {
  return COMUNS.includes(s.toLowerCase()) || sequencia(s, 4) || /(.)\1{2,}/.test(s);
}

export function requisitosSenha(s: string) {
  return {
    tamanho: s.length >= 10,
    minuscula: /[a-z]/.test(s),
    maiuscula: /[A-Z]/.test(s),
    numero: /[0-9]/.test(s),
    simbolo: /[^A-Za-z0-9]/.test(s),
    semPadrao: !senhaFraca(s),
  };
}

export function erroSenha(s: string): string | null {
  const r = requisitosSenha(s);
  const falta: string[] = [];
  if (!r.tamanho) falta.push("10 caracteres");
  if (!r.maiuscula) falta.push("letra maiúscula");
  if (!r.minuscula) falta.push("letra minúscula");
  if (!r.numero) falta.push("número");
  if (!r.simbolo) falta.push("símbolo");
  if (falta.length) return `A senha precisa ter: ${falta.join(", ")}.`;
  if (!r.semPadrao) return "Evite sequências (abcd, 1234), caracteres repetidos e senhas comuns.";
  return null;
}

export const soDigitos = (v: string) => v.replace(/\D/g, "");

export function formatarCPF(v: string) {
  const d = soDigitos(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

export function formatarData(v: string) {
  const d = soDigitos(v).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function formatarTelefone(v: string) {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function cpfValido(valor: string) {
  const d = soDigitos(valor);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += parseInt(d[i]) * (10 - i);
  let dv = (soma * 10) % 11;
  if (dv === 10 || dv === 11) dv = 0;
  if (dv !== parseInt(d[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += parseInt(d[i]) * (11 - i);
  dv = (soma * 10) % 11;
  if (dv === 10 || dv === 11) dv = 0;
  return dv === parseInt(d[10]);
}

export function telefoneParaE164(valor: string): string | null {
  const d = soDigitos(valor).replace(/^0+/, "");
  if (d.length < 10) return null;
  if (/^(\d)\1+$/.test(d)) return null;
  if (d.length >= 6 && ("0123456789".includes(d) || "9876543210".includes(d))) return null;
  const e164 = `+55${d}`;
  const p = parsePhoneNumberFromString(e164);
  return p && p.isValid() ? e164 : null;
}

export function dataParaISO(valor: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  if (!m) return null;
  const [, dd, mm, aaaa] = m;
  const dt = new Date(Number(aaaa), Number(mm) - 1, Number(dd));
  if (dt.getFullYear() !== Number(aaaa) || dt.getMonth() !== Number(mm) - 1 || dt.getDate() !== Number(dd)) return null;
  return `${aaaa}-${mm}-${dd}`;
}

export function calcularIdade(iso: string): number {
  const nasc = new Date(iso);
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const dm = hoje.getMonth() - nasc.getMonth();
  if (dm < 0 || (dm === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

export type DadosPerfil = {
  cpf: string;
  telefone: string;
  nascimento: string;
  cpfResponsavel: string;
};

export type ErrosPerfil = Partial<Record<keyof DadosPerfil, string>>;

export function validarPerfil(d: DadosPerfil): { erros: ErrosPerfil; menor: boolean } {
  const erros: ErrosPerfil = {};
  let menor = false;

  const iso = dataParaISO(d.nascimento);
  if (!d.nascimento) erros.nascimento = "Informe a data de nascimento.";
  else if (!iso) erros.nascimento = "Data inválida. Use dd/mm/aaaa.";
  else {
    const idade = calcularIdade(iso);
    if (idade < 0) erros.nascimento = "A data não pode ser no futuro.";
    else if (idade < 4) erros.nascimento = "A conta deve pertencer a alguém com pelo menos 4 anos.";
    else if (idade > 120) erros.nascimento = "Informe uma data de nascimento válida.";
    else if (idade < 18) {
      menor = true;
      if (!d.cpfResponsavel) erros.cpfResponsavel = "CPF do responsável é obrigatório para menores de 18 anos.";
      else if (!cpfValido(d.cpfResponsavel)) erros.cpfResponsavel = "CPF do responsável inválido.";
    }
  }

  if (!d.cpf) erros.cpf = "Informe o CPF.";
  else if (!cpfValido(d.cpf)) erros.cpf = "CPF inválido.";

  if (!d.telefone) erros.telefone = "Informe o telefone.";
  else if (!telefoneParaE164(d.telefone)) erros.telefone = "Telefone inválido. Use DDD + número.";

  return { erros, menor };
}

export function mensagemErroServidor(e: any): string {
  const status = e?.response?.status;
  const msg = e?.response?.data?.message;
  if (status === 409) return msg ?? "Este CPF já está cadastrado em outra conta.";
  if (msg) return msg;
  if (!e?.response) return "Sem resposta do servidor. Confira a internet e tente de novo.";
  return `Erro ${status} ao salvar o perfil.`;
}

export async function enviarPerfil(nome: string, d: DadosPerfil, token?: string) {
  const iso = dataParaISO(d.nascimento);
  const menor = !!iso && calcularIdade(iso) < 18;
  const body: Record<string, string | null> = {
    name: nome,
    cpf: soDigitos(d.cpf),
    phone: telefoneParaE164(d.telefone),
    birthDate: iso,
  };
  if (menor) body.responsibleCpf = soDigitos(d.cpfResponsavel);
  return api.post("/auth/sync-profile", body, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
}
