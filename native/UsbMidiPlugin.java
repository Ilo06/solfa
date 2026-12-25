package io.github.ilo06.solfa;

import android.content.Context;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

@CapacitorPlugin(name = "UsbMidi")
public class UsbMidiPlugin extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> open = new HashMap<>();
    private MidiManager manager;

    private final MidiManager.DeviceCallback callback = new MidiManager.DeviceCallback() {
        @Override
        public void onDeviceAdded(MidiDeviceInfo info) {
            connect(info);
            notifyListeners("devices", devices());
        }

        @Override
        public void onDeviceRemoved(MidiDeviceInfo info) {
            close(open.remove(info.getId()));
            notifyListeners("devices", devices());
        }
    };

    @PluginMethod
    public void start(PluginCall call) {
        handler.post(() -> {
            if (manager == null) {
                manager = (MidiManager) getContext().getSystemService(Context.MIDI_SERVICE);
                if (manager == null) {
                    call.reject("This device has no MIDI support");
                    return;
                }
                manager.registerDeviceCallback(callback, handler);
                for (MidiDeviceInfo info : manager.getDevices()) connect(info);
            }
            call.resolve(devices());
        });
    }

    private void connect(MidiDeviceInfo info) {
        // An "output port" of the device is what we read from.
        if (info.getOutputPortCount() == 0) return;
        manager.openDevice(info, device -> {
            if (device == null) return;
            open.put(info.getId(), device);
            for (int i = 0; i < info.getOutputPortCount(); i++) {
                MidiOutputPort port = device.openOutputPort(i);
                if (port != null) port.connect(receiver(String.valueOf(info.getId())));
            }
        }, handler);
    }

    private MidiReceiver receiver(String id) {
        return new MidiReceiver() {
            private int status = 0;
            private final int[] data = new int[2];
            private int count = 0;

            @Override
            public void onSend(byte[] msg, int offset, int length, long timestamp) {
                long age = timestamp == 0 ? 0 : (System.nanoTime() - timestamp) / 1_000_000;
                long time = System.currentTimeMillis() - age;
                for (int i = offset; i < offset + length; i++) {
                    int b = msg[i] & 0xFF;
                    if (b >= 0xF8) continue; // real-time (clock, active sensing)
                    if (b >= 0x80) {
                        status = b < 0xF0 ? b : 0;
                        count = 0;
                    } else if (status != 0) {
                        data[count++] = b;
                        int size = (status & 0xE0) == 0xC0 ? 1 : 2;
                        if (count == size) {
                            JSArray bytes = new JSArray();
                            bytes.put(status);
                            for (int k = 0; k < size; k++) bytes.put(data[k]);
                            JSObject event = new JSObject();
                            event.put("id", id);
                            event.put("data", bytes);
                            event.put("time", time);
                            notifyListeners("message", event);
                            count = 0;
                        }
                    }
                }
            }
        };
    }

    private JSObject devices() {
        JSArray list = new JSArray();
        for (MidiDeviceInfo info : manager.getDevices()) {
            if (info.getOutputPortCount() == 0) continue;
            Bundle p = info.getProperties();
            JSObject d = new JSObject();
            d.put("id", String.valueOf(info.getId()));
            d.put("name", p.getString(MidiDeviceInfo.PROPERTY_NAME, "Unknown device"));
            d.put("manufacturer", p.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER, ""));
            list.put(d);
        }
        JSObject result = new JSObject();
        result.put("devices", list);
        return result;
    }

    private void close(MidiDevice device) {
        if (device == null) return;
        try {
            device.close();
        } catch (IOException ignored) {
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (manager != null) manager.unregisterDeviceCallback(callback);
        for (MidiDevice device : open.values()) close(device);
        open.clear();
    }
}
