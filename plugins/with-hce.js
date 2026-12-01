const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const AID = "D2760000850101";
const SERVICE = "com.reactnativehce.services.CardService";

const AID_LIST_XML = `<?xml version="1.0" encoding="utf-8"?>
<host-apdu-service xmlns:android="http://schemas.android.com/apk/res/android"
                   android:description="@string/app_name"
                   android:requireDeviceUnlock="false">
  <aid-group android:category="other"
             android:description="@string/app_name">
    <aid-filter android:name="${AID}" />
  </aid-group>
</host-apdu-service>
`;

function garantir(lista, nome, atributos) {
  if (lista.some((i) => i.$ && i.$["android:name"] === nome)) return;
  lista.push({ $: { "android:name": nome, ...atributos } });
}

function withHceManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    manifest["uses-permission"] = manifest["uses-permission"] ?? [];
    garantir(manifest["uses-permission"], "android.permission.NFC", {});

    manifest["uses-feature"] = manifest["uses-feature"] ?? [];
    garantir(manifest["uses-feature"], "android.hardware.nfc", { "android:required": "false" });
    garantir(manifest["uses-feature"], "android.hardware.nfc.hce", { "android:required": "false" });

    const app = manifest.application[0];
    app.service = app.service ?? [];
    if (!app.service.some((s) => s.$["android:name"] === SERVICE)) {
      app.service.push({
        $: {
          "android:name": SERVICE,
          "android:exported": "true",
          "android:enabled": "false",
          "android:permission": "android.permission.BIND_NFC_SERVICE",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.nfc.cardemulation.action.HOST_APDU_SERVICE" } }],
            category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
          },
        ],
        "meta-data": [
          { $: { "android:name": "android.nfc.cardemulation.host_apdu_service", "android:resource": "@xml/aid_list" } },
        ],
      });
    }
    return cfg;
  });
}

function withHceAidList(config) {
  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "aid_list.xml"), AID_LIST_XML);
      return cfg;
    },
  ]);
}

module.exports = function withHce(config) {
  return withHceAidList(withHceManifest(config));
};
