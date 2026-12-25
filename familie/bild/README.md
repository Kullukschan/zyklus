Erkennt auf dem Gerät, was auf einem Foto zu sehen ist, und schlägt Begriffe aus `begriffe.txt` vor. Es wird nichts verschickt.

- `bild-1.onnx`: Bildteil von [TinyCLIP ViT-40M/32](https://huggingface.co/wkcn/TinyCLIP-ViT-40M-32-Text-19M-LAION400M) (MIT, Microsoft), mit `werkzeug.py` auf 28 MB verkleinert
- `ort.js`, `ort-wasm.js`, `ort-wasm.wasm`: [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) 1.31.1 (MIT, Microsoft), umbenannt und ohne Verweis auf die Quellzuordnung
- `begriffe.js`: von `werkzeug.py` erzeugt. Neue Begriffe in `begriffe.txt` ergänzen und das Werkzeug laufen lassen
- `erkennung.js`: der Hintergrundprozess. Bei einem neuen Modell den Dateinamen hochzählen, damit Handys es neu laden

Gemessen mit 612 Fotos aus Open Images (87 Arten von Gegenständen): Das Richtige stand bei 68 % an erster Stelle, bei 88 % unter den ersten drei und bei 92 % unter den ersten fünf Vorschlägen.

`bild-1.onnx` steckt nicht in `Familie.apk`. Die Android-App holt es beim ersten Foto von GitHub Pages (Ersatz: raw.githubusercontent.com, Branch `main`), prüft Größe und SHA-256 (`erkennung.js`) und behält es im Cache `bildmodell`. Die Datei muss deshalb unter diesem Namen auf `main` bleiben, solange noch eine App-Fassung sie braucht.
