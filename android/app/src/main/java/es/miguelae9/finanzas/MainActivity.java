package es.miguelae9.finanzas;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SyncFolderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
