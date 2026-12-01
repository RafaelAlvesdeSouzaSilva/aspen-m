import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Image,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile } from "firebase/auth";
import { auth } from "@/services/firebase";
import CampoCadastro from "@/components/campo-cadastro";
import {
  calcularIdade, dataParaISO, enviarPerfil, erroSenha, formatarCPF,
  formatarData, formatarTelefone, mensagemErroServidor, validarPerfil,
} from "@/services/cadastro";

function traduzirErroFirebase(codigo: string) {
  switch (codigo) {
    case "auth/email-already-in-use":
      return "E-mail já cadastrado.";
    case "auth/invalid-email":
      return "E-mail inválido.";
    case "auth/weak-password":
      return "Senha muito fraca. Use pelo menos 6 caracteres.";
    case "auth/password-does-not-meet-requirements":
      return "A senha não atende aos requisitos de segurança. Use 10 caracteres ou mais, com maiúscula, minúscula, número e símbolo (ex.: @ # !).";
    case "auth/network-request-failed":
      return "Sem conexão com a internet. Confira o Wi-Fi ou os dados móveis.";
    case "auth/too-many-requests":
      return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
    case "auth/operation-not-allowed":
      return "Cadastro por e-mail desativado no Firebase (Authentication > Sign-in method).";
    default:
      return `Não foi possível criar a conta (${codigo || "sem código"}).`;
  }
}

export default function Register() {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [nascimento, setNascimento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [cpfResponsavel, setCpfResponsavel] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarConfirmar, setMostrarConfirmar] = useState(false);
  const [aceito, setAceito] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});

  const iso = dataParaISO(nascimento);
  const idade = iso ? calcularIdade(iso) : null;
  const menor = idade !== null && idade >= 4 && idade < 18;

  const handleCadastro = async () => {
    const novos: Record<string, string> = {};
    if (nome.trim().length < 3) novos.nome = "Informe seu nome completo.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) novos.email = "E-mail inválido.";
    const dados = { cpf, telefone, nascimento, cpfResponsavel };
    Object.assign(novos, validarPerfil(dados).erros);
    const es = erroSenha(senha);
    if (es) novos.senha = es;
    if (senha !== confirmar) novos.confirmar = "As senhas não coincidem.";
    setErros(novos);
    if (Object.keys(novos).length > 0) {
      Alert.alert("Atenção", "Corrija os campos destacados para continuar.");
      return;
    }

    setCarregando(true);
    let credential: Awaited<ReturnType<typeof createUserWithEmailAndPassword>> | null = null;
    try {
      credential = await createUserWithEmailAndPassword(auth, email.trim(), senha);
      await updateProfile(credential.user, { displayName: nome.trim() });
      const token = await credential.user.getIdToken();
      try {
        await enviarPerfil(nome.trim(), dados, token);
      } catch (syncErr: any) {
        await credential.user.delete().catch(() => {});
        Alert.alert("Não foi possível criar a conta", mensagemErroServidor(syncErr));
        return;
      }
      await sendEmailVerification(credential.user).catch(() => {});
      router.replace("/confirmar-email" as any);
    } catch (err: any) {
      if (err.code === "auth/email-already-in-use") {
        Alert.alert(
          "E-mail já cadastrado",
          "Já existe uma conta com este e-mail. Que tal fazer login?",
          [
            { text: "Cancelar", style: "cancel" },
            { text: "Ir para login", onPress: () => router.replace("/login") },
          ]
        );
        return;
      }
      Alert.alert("Erro", traduzirErroFirebase(err.code));
    } finally {
      setCarregando(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView style={styles.container} bounces={false}>
        <View style={styles.header}>
          <Image
            source={require("@/assets/images/logo-icone.png")}
            style={styles.logoIcon}
            resizeMode="contain"
          />
          <Text style={styles.brand}>ASPEN CORE</Text>
          <Text style={styles.brandSub}>SEGURANÇA DIGITAL</Text>
          <Text style={styles.tagline}>Comece a se proteger hoje.{"\n"}É grátis.</Text>
          <View style={styles.bullets}>
            {[
              "Configuração em menos de 2 minutos",
              "Sem cartão de crédito para começar",
              "Cancele quando quiser",
            ].map((item) => (
              <View key={item} style={styles.bulletRow}>
                <Ionicons name="checkmark-circle" size={14} color="rgba(255,255,255,0.85)" />
                <Text style={styles.bulletText}>{item}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.form}>
          <Text style={styles.formTitle}>Criar conta</Text>
          <Text style={styles.formSub}>Preencha os dados abaixo para começar.</Text>

          <CampoCadastro
            label="Nome completo *"
            icone="person-outline"
            placeholder="Seu nome completo"
            value={nome}
            onChangeText={setNome}
            erro={erros.nome}
          />
          <CampoCadastro
            label="E-mail *"
            icone="mail-outline"
            placeholder="seu@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
            erro={erros.email}
          />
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
          <CampoCadastro
            label="Senha *"
            icone="lock-closed-outline"
            placeholder="Mínimo 10 caracteres"
            secureTextEntry={!mostrarSenha}
            autoCapitalize="none"
            value={senha}
            onChangeText={setSenha}
            erro={erros.senha}
            direita={
              <TouchableOpacity onPress={() => setMostrarSenha(!mostrarSenha)}>
                <Ionicons name={mostrarSenha ? "eye-off-outline" : "eye-outline"} size={16} color="#94A3B8" />
              </TouchableOpacity>
            }
          />
          <Text style={styles.hint}>Mínimo 10 caracteres com maiúscula, minúscula, número e símbolo. Evite sequências e senhas comuns.</Text>
          <CampoCadastro
            label="Confirmar senha *"
            icone="lock-closed-outline"
            placeholder="Repita a senha"
            secureTextEntry={!mostrarConfirmar}
            autoCapitalize="none"
            value={confirmar}
            onChangeText={setConfirmar}
            erro={erros.confirmar}
            direita={
              <TouchableOpacity onPress={() => setMostrarConfirmar(!mostrarConfirmar)}>
                <Ionicons name={mostrarConfirmar ? "eye-off-outline" : "eye-outline"} size={16} color="#94A3B8" />
              </TouchableOpacity>
            }
          />

          <View style={styles.checkboxRow}>
            <TouchableOpacity
              style={[styles.checkbox, aceito && styles.checkboxChecked]}
              onPress={() => setAceito(!aceito)}
            >
              {aceito && <Ionicons name="checkmark" size={12} color="white" />}
            </TouchableOpacity>
            <Text style={styles.checkText}>
              Li e concordo com os{" "}
              <Text
                style={styles.linkDestaque}
                onPress={() => router.push("/termos-de-uso" as any)}
              >
                Termos de uso
              </Text>
              {" "}e a{" "}
              <Text
                style={styles.linkDestaque}
                onPress={() => router.push("/politica-de-privacidade" as any)}
              >
                Política de privacidade
              </Text>
              .
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.btnPrimary, (!aceito || carregando) && styles.btnDisabled]}
            onPress={handleCadastro}
            disabled={!aceito || carregando}
          >
            {carregando ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.btnPrimaryText}>Criar conta gratuita</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => router.push("/login")}>
            <Text style={styles.backLink}>
              Já tem conta? <Text style={styles.linkDestaque}>Entrar</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const TEAL = "#0b6b6b";

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7f8" },
  header: {
    backgroundColor: TEAL, paddingTop: 60, paddingBottom: 32, paddingHorizontal: 24,
  },
  logoIcon: {
    width: 64,
    height: 64,
    marginBottom: 14,
  },
  brand: { color: "white", fontSize: 13, fontWeight: "700", letterSpacing: 1 },
  brandSub: { color: "rgba(255,255,255,0.7)", fontSize: 10, letterSpacing: 0.5, marginBottom: 10 },
  tagline: { color: "white", fontSize: 18, fontWeight: "600", lineHeight: 26, marginBottom: 16 },
  bullets: { gap: 6 },
  bulletRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  bulletText: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  form: {
    backgroundColor: "white", margin: 16, borderRadius: 16, padding: 24,
    shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 8, elevation: 2, marginBottom: 32,
  },
  formTitle: { fontSize: 20, fontWeight: "700", color: "#0f172a", marginBottom: 4 },
  formSub: { fontSize: 13, color: "#64748b", marginBottom: 20 },
  label: { fontSize: 12, color: "#475569", marginBottom: 6, fontWeight: "500" },
  inputWrap: {
    flexDirection: "row", alignItems: "center",
    borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 11, marginBottom: 14, backgroundColor: "#f8fafc",
  },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, fontSize: 14, color: "#0f172a" },
  hint: { fontSize: 11, color: "#94a3b8", marginTop: -8, marginBottom: 14 },
  checkboxRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 20 },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: "#cbd5e1",
    alignItems: "center", justifyContent: "center", marginTop: 1, flexShrink: 0,
  },
  checkboxChecked: { backgroundColor: TEAL, borderColor: TEAL },
  checkText: { flex: 1, fontSize: 12, color: "#64748b", lineHeight: 18 },
  btnPrimary: {
    backgroundColor: TEAL, borderRadius: 10, paddingVertical: 14,
    alignItems: "center", marginBottom: 16,
  },
  btnDisabled: { opacity: 0.5 },
  btnPrimaryText: { color: "white", fontWeight: "700", fontSize: 15 },
  linkDestaque: { color: TEAL, fontWeight: "600" },
  backLink: { textAlign: "center", fontSize: 13, color: "#64748b" },
});