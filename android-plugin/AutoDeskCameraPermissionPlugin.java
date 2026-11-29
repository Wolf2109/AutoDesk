package rs.autodijagnostikalazarevic.autodesk;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name="AutoDeskCameraPermission", permissions={@Permission(alias="camera", strings={Manifest.permission.CAMERA})})
public class AutoDeskCameraPermissionPlugin extends Plugin {
    @PluginMethod public void ensure(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) cameraResult(call);
        else requestPermissionForAlias("camera", call, "cameraResult");
    }
    @PermissionCallback private void cameraResult(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState("camera") == PermissionState.GRANTED);
        call.resolve(result);
    }
    @PluginMethod public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) { call.reject("Podešavanja nisu dostupna", e); }
    }
}
