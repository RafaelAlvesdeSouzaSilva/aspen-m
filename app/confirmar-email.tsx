import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { sendEmailVerification, signOut } from "firebase/auth";
import { auth } from "@/services/firebase";

export default function ConfirmarEmail() {
  const router = useRouter();
  const [verificando, setVerificando] = useState(false);
  const [espera, setEspera] = useState(0);
  const email = auth.currentUser?.email ?? "";

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((e) => e - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  const jaConfirmei = async () => {
    setVerificando(true);
    try {
      const u = auth.currentUser;
      if (!u) {
        router.replace("/login");
        return;
      }
      await u.reload();
      await u.getIdToken(true);
      if (auth.currentUser?.emailVerified) {
        router.replace("/(tabs)/dashboard");
      } else {
        Alert.alert("Ainda não confirmado", "Abra o e-mail que enviamos, toque no link de confirmação e volte aqui.");
      }
    } catch {
      Alert.alert("Erro", "Não foi possível verificar agora. Confira a internet e tente de novo.");
    } finally {
      setVerificando(false);
    }
  };

  const reenviar = async () => {
    const u = auth.currentUser;
    if (!u || espera > 0) return;
    try {
      await sendEmailVerification(u);
      setEspera(60);
      Alert.alert("E-mail enviado", "Confira a caixa de entrada e também o spam.");
    } catch (err: any) {
      Alert.alert(
        "Não foi possível enviar",
        err?.code === "auth/too-many-requests"
          ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
          : "Tente novamente em instantes."
      );
    }
  };

  const sair = async () => {
    await signOut(auth).catch(() => {});
    router.replace("/");
  };

  return (
    <View style={s.container}>
      <View style={s.icone}>
        <Ionicons name="mail-open-outline" size={38} color="white" />
      </View>
      <Text style={s.titulo}>Confirme seu e-mail</Text>
      <Text style={s.texto}>
        Enviamos um link de confirmação para{"\n"}
        <Text style={s.email}>{email || "o seu e-mail"}</Text>.{"\n"}
        Toque no link e depois volte aqui.
      </Text>

      <TouchableOpacity style={[s.btn, verificando && { opacity: 0.6 }]} onPress={jaConfirmei} disabled={verificando}>
        {verificando ? <ActivityIndicator color="white" /> : <Text style={s.btnTexto}>Já confirmei</Text>}
      </TouchableOpacity>

      <TouchableOpacity style={s.btnSec} onPress={reenviar} disabled={espera > 0}>
        <Text style={[s.btnSecTexto, espera > 0 && { opacity: 0.5 }]}>
          {espera > 0 ? `Reenviar e-mail (${espera}s)` : "Reenviar e-mail"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={sair}>
        <Text style={s.sair}>Sair da conta</Text>
      </TouchableOpacity>
    </View>
  );
}

const TEAL = "#0b6b6b";

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f1626", alignItems: "center", justifyContent: "center", padding: 28 },
  icone: { width: 80, height: 80, borderRadius: 40, backgroundColor: TEAL, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  titulo: { color: "white", fontSize: 22, fontWeight: "700", marginBottom: 10 },
  texto: { color: "#94a3b8", fontSize: 14, textAlign: "center", lineHeight: 21, marginBottom: 28 },
  email: { color: "white", fontWeight: "600" },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignSelf: "stretch", alignItems: "center", marginBottom: 12 },
  btnTexto: { color: "white", fontWeight: "700", fontSize: 15 },
  btnSec: { borderColor: TEAL, borderWidth: 1, borderRadius: 12, paddingVertical: 14, alignSelf: "stretch", alignItems: "center", marginBottom: 20 },
  btnSecTexto: { color: "#5eead4", fontWeight: "600", fontSize: 14 },
  sair: { color: "#94a3b8", fontSize: 13 },
});
