"""Maia-3 5M (official PyTorch checkpoint) -> public/second-best/vendor/maia3-5m.onnx, plus maia-refs.json for second-best.test.mjs.
Run in an empty scratch folder:
  git clone --depth 1 https://github.com/CSSLab/maia3.git maia3-src; mkdir ckpt
  curl -L -o ckpt/maia3-5m.pt https://huggingface.co/UofTCSSLab/Maia3-5M/resolve/main/maia3-5m.pt
  pip install torch onnx onnxruntime chess numpy huggingface_hub; python convert.py
Then copy ckpt/m16.onnx over the .onnx (new file name if it changed: vendor/ is cached forever) and refs.json here.
The checks at the end compare both files with the official model (max difference of the raw move scores)."""
import sys, torch, numpy as np, chess, json, onnx, random
sys.path.insert(0, "maia3-src")
from types import SimpleNamespace
from maia3.model_registry import resolve_model_spec
from maia3.models import MAIA3Model
from maia3.dataset import tokenize_board
from maia3.utils import get_all_possible_moves, mirror_move
spec = resolve_model_spec("maia3-5m")
cfg = dict(history=8, use_padding=True, include_time_info=False, dim_emb=128, dim_vit=192, num_blocks=8, num_heads=6, mlp_ratio=2.0,
  dropout=0.0, head_hid_dim=192, use_gab=True, gab_gen_size=64, gab_per_square_dim=0, gab_intermediate_dim=64, use_rms_norm=True,
  omit_qkv_biases=True, activation="gelu", use_relative_bias=False, use_absolute_pe=False)
cfg.update(spec.config); print(cfg)
sd = torch.load("ckpt/maia3-5m.pt", map_location="cpu", weights_only=True)
print(type(sd), list(sd)[:4])
for k in ("model_state_dict", "state_dict", "model"):
    if k in sd: sd = sd[k]; break
sd = {k.replace("smolgen", "gab").replace("module.", "").replace("_orig_mod.", ""): v for k, v in sd.items()}
m = MAIA3Model(SimpleNamespace(**cfg)); print(m.load_state_dict(sd, strict=False)); m.eval()
import math
class RMS(torch.nn.Module):
    def __init__(s, o): super().__init__(); s.weight = o.weight; s.eps = o.eps if o.eps is not None else torch.finfo(torch.float32).eps
    def forward(s, x): return x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + s.eps) * s.weight
orig = MAIA3Model(SimpleNamespace(**cfg)); orig.load_state_dict(sd); orig.eval()
for l in m.transformer.layers: l.norm1 = RMS(l.norm1); l.norm2 = RMS(l.norm2)
class W(torch.nn.Module):
    def __init__(s, m): super().__init__(); s.m = m
    def forward(s, tokens, elo_self, elo_oppo):  # models.py forward, promotions vectorised, ponder head dropped
        m, c = s.m, s.m.cfg
        def emb(e):
            q = torch.clamp(e, 0, 5000).unsqueeze(1) / 5000
            return (q * m.elo_embedding_low.weight + (1 - q) * m.elo_embedding_high.weight).unsqueeze(1).expand(-1, 64, -1)
        x = m.transformer(m.token_projection(torch.cat([tokens, emb(elo_self), emb(elo_oppo)], -1)))
        f, t = m.proj_sq_from(x), m.proj_sq_to(x); k = math.sqrt(c.head_hid_dim)
        base = torch.matmul(f, t.transpose(1, 2)) / k
        pr = base[:, 48:56, 56:64].unsqueeze(-1) + (m.promo_bias_proj(t[:, 56:64]) * k).unsqueeze(1)
        v = m.last_ln(x.mean(1)); v = m.fc_value(torch.relu(m.fc_value_hid(v)))
        return torch.cat([base.reshape(-1, 4096), pr.reshape(-1, 256)], 1), v
w = W(m)
x = torch.zeros(1, 64, 96); e = torch.tensor([2600.])
torch.onnx.export(w, (x, e, e), "ckpt/m32.onnx", input_names=["tokens", "elo_self", "elo_oppo"], output_names=["logits_move", "logits_value"], opset_version=17, dynamo=False)
# weights stored as float16 with a Cast back to float32: half the download, float32 arithmetic everywhere
from onnx import numpy_helper, helper, TensorProto
g = onnx.load("ckpt/m32.onnx"); casts = []
for i, t in enumerate(list(g.graph.initializer)):
    if t.data_type == TensorProto.FLOAT and np.prod(t.dims) >= 256:
        n = t.name; h = numpy_helper.from_array(numpy_helper.to_array(t).astype(np.float16), n + "_h")
        t.CopyFrom(h); casts.append(helper.make_node("Cast", [n + "_h"], [n], to=TensorProto.FLOAT))
for c in reversed(casts): g.graph.node.insert(0, c)
onnx.checker.check_model(g); onnx.save(g, "ckpt/m16.onnx")
import os; print(os.path.getsize("ckpt/m32.onnx"), os.path.getsize("ckpt/m16.onnx"))
# reference positions, with real history, for the JS port to reproduce
moves = get_all_possible_moves(); random.seed(3); refs = []
for g in range(8):
    b = chess.Board(); hist = [tokenize_board(b)]; played = []
    for ply in range(random.randint(0, 90)):
        lm = list(b.legal_moves)
        if not lm: break
        mv = random.choice(lm); b.push(mv); played.append(mv.uci()); hist.append(tokenize_board(b))
    if b.is_game_over(): continue
    h = hist[-8:]; h = [h[0]] * (8 - len(h)) + h
    t = torch.cat(h, 1).unsqueeze(0)
    with torch.no_grad(): lo, va, _ = orig(t, e, torch.tensor([2000.]))  # the official model, not the rewrite
    ids = {u: moves.index(u if b.turn else mirror_move(u)) for u in (q.uci() for q in b.legal_moves)}
    p = torch.softmax(lo[0][list(ids.values())], 0).tolist()
    refs.append(dict(moves=played, fen=b.fen(), probs=dict(zip(ids, p)), value=torch.softmax(va[0], 0).tolist()))
json.dump(refs, open("refs.json", "w")); print(len(refs))
import onnxruntime as ort
for f in ("m32", "m16"):
    s = ort.InferenceSession(f"ckpt/{f}.onnx", providers=["CPUExecutionProvider"])
    o = s.run(None, dict(tokens=t.numpy(), elo_self=np.array([2600.], np.float32), elo_oppo=np.array([2000.], np.float32)))
    print(f, abs(o[0] - lo.numpy()).max())
