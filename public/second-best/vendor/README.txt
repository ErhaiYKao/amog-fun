Third-party files used by amog.fun/second-best. The game's own source: https://github.com/ErhaiYKao/amog-fun

maia3-5m.onnx (AGPL-3.0, see AGPL-3.0.txt)
  Maia-3 5M by Daniel Monroe, George Eilender, Philip Chalmers, Zhenwei Tang and Ashton Anderson, University of Toronto CSSLab.
  Code: https://github.com/CSSLab/maia3   Weights: https://huggingface.co/UofTCSSLab/Maia3-5M
  Paper: "Chessformer: A Unified Architecture for Chess Modeling", https://arxiv.org/abs/2605.19091
  Changed: exported from the PyTorch checkpoint to ONNX, weights stored as float16, clock output left out
  (tools/second-best/convert.py in the game's source).

stockfish-19-lite-single.js, stockfish-19-lite-single.wasm (GPL-3.0, see GPL-3.0.txt)
  Stockfish.js 19.0.2, unchanged. https://github.com/nmrugg/stockfish.js
  Based on Stockfish by the Stockfish developers. https://github.com/official-stockfish/Stockfish

chess-1.4.0.js (BSD-2-Clause)
  chess.js 1.4.0, Copyright (c) Jeff Hlywa. https://github.com/jhlywa/chess.js

../pieces/*.svg (GPL-2.0 or later)
  Chess pieces by Colin M.L. Burnett, taken from https://github.com/lichess-org/lila (public/piece/cburnett).

Loaded from the jsDelivr CDN: ONNX Runtime Web 1.31.1 (MIT), https://github.com/microsoft/onnxruntime

--- chess.js license ---
Copyright (c) 2025, Jeff Hlywa
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
