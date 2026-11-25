package es.miguelae9.finanzas;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Acceso a la carpeta compartida con Syncthing-Fork mediante el Storage Access Framework.
 * La carpeta se elige una vez; el permiso se guarda de forma persistente (takePersistableUriPermission)
 * y sobrevive a reinicios de la app y del teléfono.
 */
@CapacitorPlugin(name = "SyncFolder")
public class SyncFolderPlugin extends Plugin {
    private static final String PREFS = "sync_folder";
    private static final String KEY_URI = "tree_uri";
    private static final String MIME_DIR = Document.MIME_TYPE_DIR;

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    private ContentResolver cr() { return getContext().getContentResolver(); }

    private Uri treeUri() {
        String s = prefs().getString(KEY_URI, null);
        return s == null ? null : Uri.parse(s);
    }

    private boolean hasPermission(Uri tree) {
        for (UriPermission p : cr().getPersistedUriPermissions()) {
            if (p.getUri().equals(tree) && p.isReadPermission() && p.isWritePermission()) return true;
        }
        return false;
    }

    private String displayName(Uri tree) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            return docId.contains(":") ? docId.substring(docId.indexOf(':') + 1) : docId;
        } catch (Exception e) { return tree.toString(); }
    }

    private JSObject statusObj() {
        JSObject r = new JSObject();
        Uri tree = treeUri();
        r.put("configured", tree != null);
        if (tree == null) { r.put("ok", false); return r; }
        boolean ok = hasPermission(tree);
        if (ok) {
            // comprobar que la carpeta sigue existiendo
            Cursor c = null;
            try {
                Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                c = cr().query(doc, new String[]{Document.COLUMN_DOCUMENT_ID}, null, null, null);
                ok = c != null && c.moveToFirst();
            } catch (Exception e) { ok = false; } finally { if (c != null) c.close(); }
            if (!ok) r.put("reason", "La carpeta ya no existe o no está disponible.");
        } else r.put("reason", "Se perdió el permiso de acceso a la carpeta. Vuelve a elegirla.");
        r.put("ok", ok);
        r.put("name", displayName(tree));
        r.put("uri", tree.toString());
        return r;
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(statusObj()); }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        // abrir el selector directamente en la carpeta sugerida (por defecto «Finanzas» del almacenamiento interno)
        String initial = call.getString("initialPath", "Finanzas");
        Uri current = treeUri();
        try {
            Uri start = current != null
                ? DocumentsContract.buildDocumentUriUsingTree(current, DocumentsContract.getTreeDocumentId(current))
                : DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:" + initial);
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, start);
        } catch (Exception ignored) {}
        startActivityForResult(call, i, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = statusObj(); r.put("cancelled", true); call.resolve(r); return;
        }
        Uri tree = result.getData().getData();
        try {
            cr().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (SecurityException e) { call.reject("No se pudo conservar el permiso: " + e.getMessage()); return; }
        Uri old = treeUri();
        if (old != null && !old.equals(tree)) {
            try { cr().releasePersistableUriPermission(old, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); } catch (Exception ignored) {}
        }
        prefs().edit().putString(KEY_URI, tree.toString()).apply();
        call.resolve(statusObj());
    }

    @PluginMethod
    public void forget(PluginCall call) {
        Uri old = treeUri();
        if (old != null) {
            try { cr().releasePersistableUriPermission(old, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); } catch (Exception ignored) {}
        }
        prefs().edit().remove(KEY_URI).apply();
        call.resolve(statusObj());
    }

    // ---------- navegación por rutas relativas ("FinanzasSync/v1/abc") ----------

    private static class Child { String id; String name; String mime; long size; long mtime; }

    private java.util.List<Child> children(Uri tree, String parentId) {
        java.util.List<Child> out = new java.util.ArrayList<>();
        Uri uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        Cursor c = null;
        try {
            c = cr().query(uri, new String[]{Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED}, null, null, null);
            while (c != null && c.moveToNext()) {
                Child ch = new Child();
                ch.id = c.getString(0); ch.name = c.getString(1); ch.mime = c.getString(2);
                ch.size = c.isNull(3) ? 0 : c.getLong(3); ch.mtime = c.isNull(4) ? 0 : c.getLong(4);
                out.add(ch);
            }
        } finally { if (c != null) c.close(); }
        return out;
    }

    private Child find(Uri tree, String parentId, String name) {
        for (Child ch : children(tree, parentId)) if (name.equals(ch.name)) return ch;
        return null;
    }

    /** Devuelve el id de documento de la ruta, o null si no existe. Si create=true, crea las carpetas que falten. */
    private String resolveDir(Uri tree, String path, boolean create) throws Exception {
        String id = DocumentsContract.getTreeDocumentId(tree);
        if (path == null || path.isEmpty()) return id;
        for (String part : path.split("/")) {
            if (part.isEmpty() || part.equals(".")) continue;
            if (part.equals("..")) throw new Exception("Ruta no permitida");
            Child ch = find(tree, id, part);
            if (ch == null) {
                if (!create) return null;
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                Uri made = DocumentsContract.createDocument(cr(), parent, MIME_DIR, part);
                if (made == null) throw new Exception("No se pudo crear la carpeta " + part);
                id = DocumentsContract.getDocumentId(made);
            } else {
                if (!MIME_DIR.equals(ch.mime)) throw new Exception(part + " no es una carpeta");
                id = ch.id;
            }
        }
        return id;
    }

    private Uri requireTree(PluginCall call) {
        Uri tree = treeUri();
        if (tree == null) { call.reject("Carpeta de sincronización sin configurar"); return null; }
        if (!hasPermission(tree)) { call.reject("Sin permiso para la carpeta de sincronización"); return null; }
        return tree;
    }

    private static String parentOf(String p) { int i = p.lastIndexOf('/'); return i < 0 ? "" : p.substring(0, i); }
    private static String nameOf(String p) { int i = p.lastIndexOf('/'); return i < 0 ? p : p.substring(i + 1); }

    @PluginMethod
    public void list(PluginCall call) {
        Uri tree = requireTree(call); if (tree == null) return;
        try {
            String id = resolveDir(tree, call.getString("path", ""), false);
            JSArray arr = new JSArray();
            if (id != null) for (Child ch : children(tree, id)) {
                JSObject o = new JSObject();
                o.put("name", ch.name); o.put("isDir", MIME_DIR.equals(ch.mime)); o.put("size", ch.size); o.put("mtime", ch.mtime);
                arr.put(o);
            }
            JSObject r = new JSObject(); r.put("entries", arr); call.resolve(r);
        } catch (Exception e) { call.reject("Error al listar: " + e.getMessage()); }
    }

    @PluginMethod
    public void read(PluginCall call) {
        Uri tree = requireTree(call); if (tree == null) return;
        String path = call.getString("path", "");
        try {
            String dirId = resolveDir(tree, parentOf(path), false);
            Child ch = dirId == null ? null : find(tree, dirId, nameOf(path));
            if (ch == null) { call.reject("No existe: " + path); return; }
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, ch.id);
            try (InputStream in = cr().openInputStream(doc)) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[16384]; int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                JSObject r = new JSObject(); r.put("data", new String(bo.toByteArray(), StandardCharsets.UTF_8)); call.resolve(r);
            }
        } catch (Exception e) { call.reject("Error al leer: " + e.getMessage()); }
    }

    @PluginMethod
    public void write(PluginCall call) {
        Uri tree = requireTree(call); if (tree == null) return;
        String path = call.getString("path", "");
        String data = call.getString("data", "");
        try {
            String dirId = resolveDir(tree, parentOf(path), true);
            String name = nameOf(path);
            Child ch = find(tree, dirId, name);
            Uri doc;
            if (ch == null) {
                // octet-stream: el proveedor conserva el nombre tal cual, sin añadir extensiones
                doc = DocumentsContract.createDocument(cr(), DocumentsContract.buildDocumentUriUsingTree(tree, dirId), "application/octet-stream", name);
                if (doc == null) throw new Exception("No se pudo crear " + name);
            } else doc = DocumentsContract.buildDocumentUriUsingTree(tree, ch.id);
            try (OutputStream out = cr().openOutputStream(doc, "wt")) {
                out.write(data.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
            call.resolve();
        } catch (Exception e) { call.reject("Error al escribir: " + e.getMessage()); }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        Uri tree = requireTree(call); if (tree == null) return;
        String path = call.getString("path", "");
        try {
            String dirId = resolveDir(tree, parentOf(path), false);
            Child ch = dirId == null ? null : find(tree, dirId, nameOf(path));
            if (ch != null) DocumentsContract.deleteDocument(cr(), DocumentsContract.buildDocumentUriUsingTree(tree, ch.id));
            call.resolve();
        } catch (Exception e) { call.reject("Error al borrar: " + e.getMessage()); }
    }

    // ---------- guardar / abrir archivos sueltos (CSV y copias) ----------

    @PluginMethod
    public void saveAs(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("mime", "application/octet-stream"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "archivo"));
        startActivityForResult(call, i, "saveAsResult");
    }

    @ActivityCallback
    private void saveAsResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject(); r.put("cancelled", true); call.resolve(r); return;
        }
        try (OutputStream out = cr().openOutputStream(result.getData().getData(), "wt")) {
            out.write(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
            JSObject r = new JSObject(); r.put("cancelled", false); call.resolve(r);
        } catch (Exception e) { call.reject("No se pudo guardar: " + e.getMessage()); }
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        startActivityForResult(call, i, "openFileResult");
    }

    @ActivityCallback
    private void openFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject(); r.put("cancelled", true); call.resolve(r); return;
        }
        Uri uri = result.getData().getData();
        try (InputStream in = cr().openInputStream(uri)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384]; int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            String name = uri.getLastPathSegment();
            Cursor c = cr().query(uri, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null) { if (c.moveToFirst()) name = c.getString(0); c.close(); }
            JSObject r = new JSObject(); r.put("cancelled", false); r.put("name", name); r.put("data", new String(bo.toByteArray(), StandardCharsets.UTF_8)); call.resolve(r);
        } catch (Exception e) { call.reject("No se pudo abrir: " + e.getMessage()); }
    }
}
