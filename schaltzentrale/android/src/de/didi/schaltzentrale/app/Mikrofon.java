package de.didi.schaltzentrale.app;

import android.content.Context;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import de.didi.schaltzentrale.kern.Gehoer;
import java.io.IOException;

/** Ton vom Mikrofon, 16 kHz. Er wird nur durchgereicht. */
final class Mikrofon implements AutoCloseable {
    private final AudioRecord a;

    @SuppressWarnings("MissingPermission")
    Mikrofon(Context c) throws IOException {
        // Acht Sekunden Vorrat, falls ein langsames Handy zum Erkennen länger braucht
        int puffer = Math.max(AudioRecord.getMinBufferSize(Gehoer.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), Gehoer.RATE * 2 * 8);
        try {
            a = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, Gehoer.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, puffer);
        } catch (IllegalArgumentException | SecurityException e) {
            throw new IOException(e);
        }
        if (a.getState() != AudioRecord.STATE_INITIALIZED) {
            a.release();
            throw new IOException("Mikrofon belegt");
        }
        a.startRecording();
        if (a.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
            a.release();
            throw new IOException("Mikrofon belegt");
        }
    }

    void lies(short[] ton) throws IOException {
        for (int n = 0; n < ton.length; ) {
            int k = a.read(ton, n, ton.length - n);
            if (k <= 0) throw new IOException("Mikrofon liefert nichts, " + k);
            n += k;
        }
    }

    @Override
    public void close() {
        a.release();
    }
}
