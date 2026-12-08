package in.dawaghar.care;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;

import org.json.*;

import java.io.*;
import java.net.*;
import java.util.Locale;

final class Network {
    static String origin(String input) throws Exception {
        String value = input.trim();
        if (value.isEmpty()) return "";
        URI u = new URI(value);
        String host = u.getHost();
        if (host == null
                || u.getRawUserInfo() != null
                || u.getQuery() != null
                || u.getFragment() != null
                || !("".equals(u.getPath()) || "/".equals(u.getPath()))
                || u.getPort() == 0
                || u.getPort() > 65535) throw new IllegalArgumentException();
        boolean loop = host.equals("127.0.0.1") || host.equals("10.0.2.2");
        if (!"https".equalsIgnoreCase(u.getScheme())
                && !(loop && "http".equalsIgnoreCase(u.getScheme())))
            throw new IllegalArgumentException();
        return u.getScheme().toLowerCase(Locale.ROOT) + "://" + u.getRawAuthority();
    }

    static byte[] bytes(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) {
            if (out.size() + n > limit) throw new IOException("Size limit");
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    static class ServiceError extends IOException {
        final int status;

        ServiceError(int status) {
            this.status = status;
        }
    }

    static Object request(String origin, String path, byte[] body, String type) throws Exception {
        if (origin.isEmpty()) throw new IOException("Server required");
        HttpURLConnection c = (HttpURLConnection) new URL(origin + path).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000);
            c.setReadTimeout(55000);
            c.setUseCaches(false);
            if (body != null) {
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", type);
                c.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body);
                }
            }
            int code = c.getResponseCode();
            if (code < 200 || code >= 300) throw new ServiceError(code);
            try (InputStream in = c.getInputStream()) {
                return new JSONTokener(new String(bytes(in, 3000000), "UTF-8")).nextValue();
            }
        } finally {
            c.disconnect();
        }
    }

    static byte[] photo(ContentResolver resolver, Uri uri) throws IOException {
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inJustDecodeBounds = true;
        try (InputStream in = resolver.openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, opts);
        }
        if (opts.outWidth < 1 || opts.outHeight < 1) throw new IOException("Unsupported photo");
        opts.inSampleSize = 1;
        while (Math.max(opts.outWidth, opts.outHeight) / opts.inSampleSize > 2300)
            opts.inSampleSize *= 2;
        opts.inJustDecodeBounds = false;
        Bitmap source;
        try (InputStream in = resolver.openInputStream(uri)) {
            source = BitmapFactory.decodeStream(in, null, opts);
        }
        if (source == null) throw new IOException("Cannot decode photo");
        Matrix matrix = new Matrix();
        try (InputStream in = resolver.openInputStream(uri)) {
            ExifInterface exif = new ExifInterface(in);
            int tag = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
            if (tag == 3 || tag == 4) matrix.setRotate(180);
            if (tag == 5 || tag == 6) matrix.setRotate(90);
            if (tag == 7 || tag == 8) matrix.setRotate(-90);
            if (tag == 2 || tag == 4 || tag == 5 || tag == 7) matrix.postScale(-1, 1);
        } catch (IOException ignored) {
        }
        Bitmap image =
                Bitmap.createBitmap(
                        source, 0, 0, source.getWidth(), source.getHeight(), matrix, true);
        if (image != source) source.recycle();
        try {
            for (int quality : new int[] {88, 76, 62, 48}) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                if (image.compress(Bitmap.CompressFormat.JPEG, quality, out)
                        && out.size() <= 1450000) return out.toByteArray();
            }
            throw new IOException("Image too large");
        } finally {
            image.recycle();
        }
    }
}
