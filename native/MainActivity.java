package io.github.ilo06.solfa;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UsbMidiPlugin.class);
        registerPlugin(PianoPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
