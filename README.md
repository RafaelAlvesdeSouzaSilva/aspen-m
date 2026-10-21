# Aspen Core Mobile

Aplicativo mobile do **Aspen Core**, produto de cibersegurança inspirado em chaves físicas como a YubiKey, que usa NFC e biometria para substituir senhas. Projeto de TCC do curso Técnico em Desenvolvimento de Sistemas (Etec de Itaquaquecetuba).

O backend está em [aspen-api](https://github.com/RafaelAlvesdeSouzaSilva/aspen-api).

## O problema

Senhas são esquecidas, reutilizadas e vulneráveis a phishing. O Aspen Core propõe uma autenticação sem senha, em que o acesso é liberado pela combinação de algo que o usuário tem (a Aspen Key, via NFC) com algo que ele é (a biometria).

## Funcionalidades

- Cadastro e login com Firebase Authentication
- Login e desbloqueio por biometria (digital ou rosto)
- Tela de desbloqueio com leitura NFC e confirmação biométrica
- Pareamento e detecção da Aspen Key por Bluetooth Low Energy
- Recuperação de senha por e-mail
- Dashboard com resumo de segurança
- Gerenciamento de dispositivos e sessões ativas
- Planos de assinatura (Básico, Padrão e Premium)
- Perfil com dados, segurança, pagamento e assinatura
- Notificações de eventos da conta
- Configurações de conta, privacidade, segurança e preferências
- Quatro idiomas: português, inglês, espanhol e francês
- Tema claro e escuro
- Termos de uso e política de privacidade

## Tecnologias

- React Native 0.81 e Expo SDK 54
- Expo Router (navegação por arquivos)
- TypeScript
- Firebase Authentication e Firestore
- Axios para comunicação com a API
- AsyncStorage
- `expo-local-authentication` (biometria)
- `react-native-nfc-manager` (NFC)
- `react-native-ble-plx` (Bluetooth)
- `expo-location` e MapLibre (última posição conhecida da Aspen Key)
- EAS Build e Gradle para gerar o APK

## Estrutura

```
app/
├── (tabs)/          telas principais: dashboard, dispositivos, planos,
│                    perfil, notificações, configurações, sessões, Aspen Keys
├── login.tsx
├── register.tsx
├── esqueci-senha.tsx
├── desbloqueio.tsx  NFC + biometria
├── aspen-key-pareamento.tsx
└── aspen-key-detalhe.tsx
components/          componentes reutilizáveis
contexts/            idiomas (i18n)
services/            api, firebase, ble, sessão
constants/           cores e tema
```

## Como rodar

Pré-requisitos: Node.js, Git e, para testar NFC e Bluetooth, um celular Android com Android Studio e JDK 17 instalados.

```bash
git clone https://github.com/RafaelAlvesdeSouzaSilva/aspen-m.git
cd aspen-m
npm install
```

**Interface e navegação:** o Expo Go basta.

```bash
npx expo start
```

**NFC e Bluetooth:** não funcionam no Expo Go, porque usam módulos nativos. Gere um build de desenvolvimento com o celular conectado:

```bash
npx expo run:android
```

## Gerar o APK

Pelo EAS Build:

```bash
npx eas build -p android --profile preview
```

Ou localmente, pelo Gradle, na pasta `android` gerada pelo `expo prebuild` (requer JDK 17).

## Configuração

- A configuração pública do Firebase está em `services/firebase.ts`.
- O endereço da API está em `services/api.ts`. Para testar contra um backend local, altere a `BASE_URL`.

## Limitações conhecidas

- O pareamento da Aspen Key fica salvo apenas no aparelho. A sincronização com o backend e com o site ainda não foi implementada.
- A detecção por Bluetooth identifica apenas a presença da Aspen Key por perto, sem troca de dados.
- O checkout de planos é simulado, sem cobrança real.


| Igor Oliveira | Integrante |
| Enzo Henrique | Integrante |
| Paulo Souza | Integrante |
