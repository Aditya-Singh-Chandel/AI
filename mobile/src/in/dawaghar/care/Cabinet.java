package in.dawaghar.care;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;

import org.json.JSONObject;

import java.io.*;
import java.security.KeyStore;
import java.time.LocalDate;
import java.util.*;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class Cabinet {
    private static final String ALIAS = "dawaghar.medicine.cabinet.v1";
    private final File dir;

    Cabinet(Context context) {
        dir = new File(context.getNoBackupFilesDir(), "cabinet");
    }

    private SecretKey key() throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        if (keys.containsAlias(ALIAS)) return (SecretKey) keys.getKey(ALIAS, null);
        KeyGenerator gen = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        gen.init(
                new KeyGenParameterSpec.Builder(
                                ALIAS,
                                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build());
        return gen.generateKey();
    }

    private AtomicFile file(String id) {
        return new AtomicFile(new File(dir, UUID.fromString(id).toString() + ".rx"));
    }

    JSONObject get(String id) throws Exception {
        AtomicFile document = file(id);
        try (DataInputStream in = new DataInputStream(document.openRead())) {
            if (in.readInt() != 1) throw new IOException("Unknown format");
            byte[] iv = new byte[12];
            in.readFully(iv);
            byte[] encrypted = Network.bytes(in, 2200000);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            cipher.updateAAD(id.getBytes("UTF-8"));
            return new JSONObject(new String(cipher.doFinal(encrypted), "UTF-8"));
        }
    }

    void put(JSONObject record) throws Exception {
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Storage unavailable");
        String id = record.getString("id");
        AtomicFile document = file(id);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD(id.getBytes("UTF-8"));
        byte[] encrypted = cipher.doFinal(record.toString().getBytes("UTF-8"));
        if (encrypted.length > 2200000) throw new IOException("Record too large");
        FileOutputStream out = document.startWrite();
        try {
            DataOutputStream data = new DataOutputStream(out);
            data.writeInt(1);
            data.write(cipher.getIV());
            data.write(encrypted);
            data.flush();
            document.finishWrite(out);
        } catch (Exception e) {
            document.failWrite(out);
            throw e;
        }
    }

    void delete(String id) throws IOException {
        AtomicFile document = file(id);
        document.delete();
        if (document.getBaseFile().exists()) throw new IOException("Record still exists");
    }

    List<JSONObject> list() throws Exception {
        List<JSONObject> records = new ArrayList<>();
        File[] files = dir.listFiles();
        if (files == null && dir.exists()) throw new IOException("Storage unavailable");
        if (files != null) {
            Set<String> ids = new HashSet<>();
            for (File f : files) {
                String name = f.getName().replaceFirst("\\.bak$", "");
                if (name.endsWith(".rx")) ids.add(name.substring(0, name.length() - 3));
            }
            for (String id : ids) {
                JSONObject record = get(id);
                record.remove("image");
                records.add(record);
            }
        }
        Collections.sort(records, (a, b) -> b.optString("date").compareTo(a.optString("date")));
        return records;
    }

    static long remainingDays(double stock, double perDay, String counted, LocalDate today) {
        long elapsed = java.time.temporal.ChronoUnit.DAYS.between(LocalDate.parse(counted), today);
        if (!Double.isFinite(stock)
                || !Double.isFinite(perDay)
                || stock < 0
                || perDay <= 0
                || elapsed < 0) throw new IllegalArgumentException();
        java.math.BigDecimal full =
                java.math.BigDecimal.valueOf(stock)
                        .divideToIntegralValue(java.math.BigDecimal.valueOf(perDay));
        return Math.max(
                0, full.min(java.math.BigDecimal.valueOf(Long.MAX_VALUE)).longValue() - elapsed);
    }
}
