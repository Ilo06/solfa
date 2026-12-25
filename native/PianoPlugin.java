package io.github.ilo06.solfa;

import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.SoundPool;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

@CapacitorPlugin(name = "Piano")
public class PianoPlugin extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<Integer, Integer> sounds = new HashMap<>(); // sample note -> sound id
    private final Map<Integer, float[]> voices = new HashMap<>(); // voice -> {stream id, volume}
    private SoundPool pool;

    @PluginMethod
    public synchronized void load(PluginCall call) {
        if (pool == null) {
            AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            SoundPool created = new SoundPool.Builder().setMaxStreams(32).setAudioAttributes(attributes).build();
            for (int note = 21; note <= 108; note += 3) {
                try (AssetFileDescriptor file = getContext().getAssets().openFd("public/piano/" + note + ".mp3")) {
                    sounds.put(note, created.load(file, 1));
                } catch (IOException e) {
                    created.release();
                    call.reject("Piano sample " + note + " is missing");
                    return;
                }
            }
            pool = created;
        }
        call.resolve();
    }

    @PluginMethod
    public synchronized void play(PluginCall call) {
        Integer sound = sounds.get(call.getInt("sample"));
        if (pool != null && sound != null) {
            float volume = call.getFloat("volume", 0.5f);
            float rate = call.getFloat("rate", 1f);
            int stream = pool.play(sound, volume, volume, 1, 0, rate);
            if (stream != 0) voices.put(call.getInt("voice"), new float[] { stream, volume });
        }
        call.resolve();
    }

    @PluginMethod
    public synchronized void stop(PluginCall call) {
        float[] voice = voices.remove(call.getInt("voice"));
        if (voice != null) {
            if (call.getBoolean("fade", true)) fade((int) voice[0], voice[1]);
            else pool.stop((int) voice[0]);
        }
        call.resolve();
    }

    // The damper: lower the volume in steps, then stop.
    private void fade(int stream, float volume) {
        if (pool == null) return;
        if (volume < 0.005f) {
            pool.stop(stream);
            return;
        }
        pool.setVolume(stream, volume, volume);
        handler.postDelayed(() -> fade(stream, volume * 0.946f), 5);
    }

    @Override
    protected synchronized void handleOnDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (pool != null) pool.release();
        pool = null;
    }
}
