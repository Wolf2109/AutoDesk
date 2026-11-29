package rs.autodijagnostikalazarevic.autodesk;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name="PhotoCredentials")
public class PhotoCredentialsPlugin extends Plugin {
    private static final String ALIAS = "autodesk-photo-token-v1";
    private SharedPreferences prefs() { return getContext().getSharedPreferences("photo_credentials", Context.MODE_PRIVATE); }
    private String key(PluginCall call) throws Exception {
        String key = call.getString("key", "");
        if (!key.startsWith("autodesk.photo.token.v1:") || key.length() > 512) throw new Exception("Invalid key");
        return key;
    }
    private synchronized SecretKey secret() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            gen.generateKey();
        }
        return (SecretKey)ks.getKey(ALIAS, null);
    }
    @PluginMethod public void get(PluginCall call) {
        try {
            String key = key(call), stored = prefs().getString(key, ""); JSObject result = new JSObject();
            if (stored.isEmpty()) { result.put("value", ""); call.resolve(result); return; }
            String[] parts = stored.split(":", 2);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            c.updateAAD(key.getBytes(StandardCharsets.UTF_8));
            result.put("value", new String(c.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8)); call.resolve(result);
        } catch (Exception e) { call.reject("Zaštićeni token nije dostupan. Obrišite ga i unesite ponovo."); }
    }
    @PluginMethod public void set(PluginCall call) {
        try {
            String key = key(call), value = call.getString("value", "");
            if (value.isEmpty() || value.length() > 512) throw new Exception("Invalid value");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, secret());
            c.updateAAD(key.getBytes(StandardCharsets.UTF_8));
            String stored = Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!prefs().edit().putString(key, stored).commit()) throw new Exception("Save failed"); call.resolve();
        } catch (Exception e) { call.reject("Čuvanje tokena nije uspelo."); }
    }
    @PluginMethod public void remove(PluginCall call) {
        try { if (!prefs().edit().remove(key(call)).commit()) throw new Exception("Remove failed"); call.resolve(); }
        catch (Exception e) { call.reject("Brisanje tokena nije uspelo."); }
    }
}
