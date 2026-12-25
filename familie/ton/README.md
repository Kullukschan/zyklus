Ordnet nächtliche Tonausschnitte auf dem Gerät einer Art von Geräusch zu. Es wird nichts verschickt.

- `ton-1.onnx`: [YAMNet](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet) von Google (Apache 2.0) in der [ONNX-Fassung von audiomagic](https://huggingface.co/audiomagic/yamnet-onnx). Geändert: Gewichte in halber Genauigkeit, nur die Ausgabe mit den Klassen
- `klang.js`: der Hintergrundprozess, benutzt onnxruntime-web aus `../bild/`. Bei einem neuen Modell den Dateinamen hochzählen, damit Handys es neu laden

Gemessen mit 1.440 Aufnahmen aus ESC-50 (36 Arten von Geräuschen, an denen auch die Zuordnung abgestimmt wurde): Das Richtige stand bei 85 % an erster Stelle und bei 95 % unter den ersten beiden Vorschlägen. Aufnahmen aus einem echten Schlafzimmer sind leiser, dort wird es schlechter sein.
