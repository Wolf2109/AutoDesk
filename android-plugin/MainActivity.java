package rs.autodijagnostikalazarevic.autodesk;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HtmlPrintPlugin.class);
        registerPlugin(PhotoCredentialsPlugin.class);
        registerPlugin(AutoDeskUpdatePlugin.class);
        registerPlugin(AutoDeskCameraPermissionPlugin.class);
        registerPlugin(AutoDeskBarcodePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
