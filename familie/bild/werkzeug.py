#!/usr/bin/env python3
"""Baut begriffe.js aus begriffe.txt und bei Bedarf das verkleinerte Bildmodell. Nur nötig, wenn sich die Begriffe ändern.

    pip install onnxruntime onnx onnx_ir numpy "tokenizers<1"
    python werkzeug.py ORDNER            nur begriffe.js
    python werkzeug.py ORDNER --modell   auch bild-1.onnx

In ORDNER liegen onnx/model.onnx und tokenizer.json aus
https://huggingface.co/onnx-community/TinyCLIP-ViT-40M-32-Text-19M-LAION400M-ONNX
"""
import base64, json, pathlib, sys
import numpy as np, onnx, onnxruntime
from tokenizers import Tokenizer

HERE, SRC = pathlib.Path(__file__).parent, pathlib.Path(sys.argv[1])
MODEL = str(SRC / "onnx" / "model.onnx")


def terms():
    kind, out = "", []
    for line in (HERE / "begriffe.txt").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line[0] == "#": continue
        if line[0] == "=": kind = line[1:]; continue
        name, words = line.split("|")
        out.append((name, kind, [w.strip() for w in words.split(",")]))
    return out


def unit(x): return x / np.linalg.norm(x, axis=-1, keepdims=True)


def embed(texts):
    tok = Tokenizer.from_file(str(SRC / "tokenizer.json")); tok.no_padding()
    ses, out = onnxruntime.InferenceSession(MODEL), []
    for t in texts:
        ids = np.array([tok.encode(t).ids], dtype=np.int64)
        out.append(ses.run(["text_embeds"], {"input_ids": ids, "attention_mask": np.ones_like(ids), "pixel_values": np.zeros((1, 3, 224, 224), np.float32)})[0][0])
    return unit(np.array(out))


def words():
    T = terms(); P = [w for t in T for w in t[2]]
    E = unit(embed(P) + embed(["a photo of " + w for w in P]))
    # je Beschreibung 512 Zahlen von -127 bis 127; die Länge gleicht erkennung.js wieder aus
    Q = np.round(E / np.abs(E).max(axis=1, keepdims=True) * 127).astype(np.int8)
    kinds = sorted({t[1] for t in T})
    data = {"kinds": kinds, "terms": [[t[0], kinds.index(t[1]), len(t[2])] for t in T], "vec": base64.b64encode(Q.tobytes()).decode()}
    (HERE / "begriffe.js").write_text("/* Erzeugt von werkzeug.py aus begriffe.txt, nicht von Hand ändern. */\nself.BEGRIFFE = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(len(T), "Begriffe,", len(P), "Beschreibungen")


def model():
    """Nur der Bildteil, Gewichte in 4 Bit, der erste Filter in halber Genauigkeit."""
    from onnx import TensorProto, helper, numpy_helper
    from onnxruntime.quantization import matmul_nbits_quantizer as nbits
    part = str(SRC / "bildteil.onnx"); onnx.utils.extract_model(MODEL, part, ["pixel_values"], ["image_embeds"], check_model=False)
    q = nbits.MatMulNBitsQuantizer(onnx.load(part), bits=4, block_size=32, is_symmetric=True, accuracy_level=4); q.process()
    m = q.model.model; g = m.graph; name = "vision_model.embeddings.patch_embedding.weight"
    w = next(i for i in g.initializer if i.name == name); g.initializer.remove(w)
    g.initializer.append(numpy_helper.from_array(numpy_helper.to_array(w).astype(np.float16), name + "_h"))
    g.node.insert(0, helper.make_node("Cast", [name + "_h"], [name], to=TensorProto.FLOAT))
    onnx.save(m, str(HERE / "bild-1.onnx"))


if "--modell" in sys.argv: model()
words()
