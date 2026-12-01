import { useState } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { sendEmailVerification } from "firebase/auth";
import { auth } from "@/services/firebase";
import CampoCadastro from "@/components/campo-cadastro";
import {
  calcularIdade, dataParaISO, enviarPerfil, formatarCPF, formatarData, formatarTelefone,
  mensagemErroServidor, validarPerfil,
} from "@/services/cadastro";

export default function CompletarCadastro() {
  const router = useRouter();
  const [cpf, setCpf] = useState("");
  const [nascimento, setNascimento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [cpfResponsavel, setCpfResponsavel] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const iso = dataParaISO(nascimento);
  const idade = iso ? calcularIdade(iso) : null;
  const menor = idade !== null && idade >= 4 && idade < 18;

  const salvar = async () => {
    const dados = { cpf, telefone, nascimento, cpfResponsavel };
    const { erros: e } = validarPerfil(dados);
    setErros(e);
    if (Object.keys(e).length > 0) return;

    const u = auth.currentUser;
    const nome = u?.displayName || u?.email?.split("@")[0] || "Usuário";
    setSalvando(true);
    try {
      await enviarPerfil(nome, dados);
      if (u && !u.emailVerified) {
        await sendEmailVerification(u).catch(() => {});
        router.replace("/confirmar-email" as any);
        return;
      }
      Alert.alert("Pronto!", "Cadastro completo.", [
        { text: "OK", onPress: () => router.replace("/(tabs)/dashboard") },
      ]);
    } catch (err: any) {
      Alert.alert("Não foi possível salvar", mensagemErroServidor(err));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={s.container} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Ionicons name="shield-checkmark-outline" size={34} color="white" />
          <Text style={s.titulo}>Complete seu cadastro</Text>
          <Text style={s.sub}>Faltam alguns dados para ativar sua conta Aspen Core.</Text>
        </View>

        <View style={s.form}>
          <CampoCadastro
            label="CPF *"
            icone="card-outline"
            placeholder="000.000.000-00"
            keyboardType="number-pad"
            value={cpf}
            onChangeText={(v) => setCpf(formatarCPF(v))}
            erro={erros.cpf}
          />
          <CampoCadastro
            label="Data de nascimento *"
            icone="calendar-outline"
            placeholder="dd/mm/aaaa"
            keyboardType="number-pad"
            value={nascimento}
            onChangeText={(v) => setNascimento(formatarData(v))}
            erro={erros.nascimento}
          />
          <CampoCadastro
            label="Telefone *"
            icone="call-outline"
            prefixo="+55"
            placeholder="(11) 99999-9999"
            keyboardType="phone-pad"
            value={telefone}
            onChangeText={(v) => setTelefone(formatarTelefone(v))}
            erro={erros.telefone}
          />
          {menor && (
            <CampoCadastro
              label="CPF do responsável *"
              icone="people-outline"
              placeholder="000.000.000-00"
              keyboardType="number-pad"
              value={cpfResponsavel}
              onChangeText={(v) => setCpfResponsavel(formatarCPF(v))}
              erro={erros.cpfResponsavel}
            />
          )}

          <TouchableOpacity style={[s.btn, salvando && { opacity: 0.6 }]} onPress={salvar} disabled={salvando}>
            {salvando ? <ActivityIndicator color="white" /> : <Text style={s.btnTexto}>Salvar e continuar</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const TEAL = "#0b6b6b";

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7f8" },
  header: { backgroundColor: TEAL, paddingTop: 70, paddingBottom: 28, paddingHorizontal: 24, gap: 6 },
  titulo: { color: "white", fontSize: 20, fontWeight: "700", marginTop: 6 },
  sub: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  form: {
    backgroundColor: "white", margin: 16, borderRadius: 16, padding: 24,
    shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 8, elevation: 2, marginBottom: 32,
  },
  btn: { backgroundColor: TEAL, borderRadius: 10, paddingVertical: 14, alignItems: "center", marginTop: 6 },
  btnTexto: { color: "white", fontWeight: "700", fontSize: 15 },
});
