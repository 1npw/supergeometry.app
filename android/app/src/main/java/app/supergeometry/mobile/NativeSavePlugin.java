package app.supergeometry.mobile;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;

import java.io.OutputStream;

@CapacitorPlugin(name = "NativeSave")
public class NativeSavePlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name", "export");
        String mime = call.getString(
            "mime", "application/octet-stream"
        );

        if (mime.isEmpty()) {
            mime = "application/octet-stream";
        }

        if (call.getString("data") == null) {
            call.reject("Missing file data");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);

        startActivityForResult(call, intent, "saveResult");
    }

    @ActivityCallback
    private void saveResult(
        PluginCall call, ActivityResult result
    ) {
        if (call == null) return;

        JSObject response = new JSObject();

        if (result.getResultCode() != Activity.RESULT_OK) {
            response.put("status", "closed");
            call.resolve(response);
            return;
        }

        Intent intent = result.getData();
        Uri uri = intent != null ? intent.getData() : null;

        if (uri == null) {
            call.reject("No destination selected");
            return;
        }

        try {
            byte[] bytes = Base64.decode(
                call.getString("data"), Base64.DEFAULT
            );

            try (OutputStream stream =
                getContext().getContentResolver()
                    .openOutputStream(uri, "w")) {

                if (stream == null) {
                    throw new Exception("Cannot open destination");
                }

                stream.write(bytes);
                stream.flush();
            }

            response.put("status", "saved");
            response.put("uri", uri.toString());
            call.resolve(response);

        } catch (Exception e) {
            call.reject("Unable to save file", e);
        }
    }
}
