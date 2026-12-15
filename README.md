# Ridge: Bilingual EV Voice Assistant

A local, read-only voice assistant that answers English and Mandarin questions about a simulated electric vehicle, using Whisper speech recognition, guide retrieval, per-vehicle session memory, and deterministic routing with a Qwen2.5 intent classifier as fallback.

[![CI](https://github.com/ms347135/ridge-ev-voice-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/ms347135/ridge-ev-voice-assistant/actions/workflows/ci.yml)
![Python 3.10](https://img.shields.io/badge/python-3.10-3776AB?logo=python&logoColor=white)
![Node 24](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

<p>
  <img src="docs/images/copilot-desktop.jpg" alt="Ridge copilot on desktop: a simulated BYD Seal at 46% charge, two answered questions with collapsible evidence from the sample owner guide" width="68%">
  <img src="docs/images/copilot-mandarin-mobile.jpg" alt="Ridge on a phone in Mandarin, answering a battery question for a simulated BYD Dolphin" width="25%">
</p>

> **Simulated data only.** Ridge has no connection to a real car. The three vehicle states, seven guide passages and evaluation prompts are demo fixtures in [`upstream/data`](upstream/data). The guides are sample text, not manufacturer documentation. Do not use the answers for driving, charging or repair decisions.

## What it does

Ask about battery level, range, charging, tire pressure or whether a trip distance fits the displayed range, by typing or speaking, in English or Mandarin (Simplified or Traditional input). Ridge:

- **Transcribes speech locally** with OpenAI Whisper tiny. The browser records up to 29 s of 16 kHz audio, sends it only to the local API, and lets you review the transcript before sending. Audio is not stored.
- **Routes the question** with bilingual rules that handle explicit requests and safety boundaries (hazards, attempts to control the car). For less explicit questions, **Qwen2.5-1.5B-Instruct** acts as a constrained classifier: one forward pass scores six letters (range, charging, tires, status, trip, unsupported) and the top intent is accepted only above a confidence threshold. The LLM never free-writes driving guidance.
- **Calls read-only tools**: `read_vehicle` (simulated state), `search_manual` (guide retrieval) and `estimate_margin` (trip arithmetic).
- **Retrieves guide passages** from a 4,096-dimensional hashed character n-gram index, filtered to the selected vehicle model and boosted by language and topic match.
- **Composes the answer** from measured demo fields, arithmetic, localized templates and the retrieved excerpt, and returns the evidence, tool sequence, router prediction and an OpenTelemetry trace ID with every turn.
- **Remembers context per vehicle**: the last 30 turns per vehicle per signed browser session, so follow-ups such as "Why?" or "为什么？" reuse the previous topic. Switching vehicles does not leak history.
- **Reads answers aloud** using the browser's speech synthesis voice.

## Architecture

```mermaid
flowchart LR
    U([User]) -->|voice| MIC[Browser recorder<br/>16 kHz float32 PCM]
    U -->|text| UI[React client]
    MIC -->|POST /api/speech| ASR[Whisper tiny<br/>local ASR]
    ASR -->|transcript for review| UI
    UI -->|POST /api/ask| API[FastAPI server]
    API --> MEM[(Session memory<br/>SQLite or PostgreSQL)]
    API --> R{Bilingual rule router}
    R -->|no explicit match| LLM[Qwen2.5-1.5B-Instruct<br/>6-way intent scoring]
    LLM --> R
    R --> T1[read_vehicle<br/>simulated state]
    R --> T2[search_manual<br/>n-gram vector retrieval]
    R --> T3[estimate_margin<br/>trip arithmetic]
    T1 --> C[Template composer<br/>EN / ZH]
    T2 --> C
    T3 --> C
    C -->|answer, evidence, tools, trace| UI
    UI -->|speechSynthesis| TTS([Browser playback])
```

| Component | File | Notes |
|---|---|---|
| HTTP API, sessions, storage | `server.py` | HMAC-signed session cookie, per-session locks, SQLite by default, PostgreSQL via `RIDGE_DATABASE_URL` |
| Routing, retrieval, composition | `engine.py` | Rules first, Qwen fallback, vector search, bilingual templates, OpenTelemetry spans |
| Model loading and inference | `inference.py` | Qwen intent scoring and Whisper transcription behind one GPU lock; falls back to rules only if models are missing |
| Client | `main.jsx`, `RoadFilm.jsx`, `ridge.css` | React 19 + Vite; Copilot, Activity (history, runtime, evaluation) and landing views |
| Demo data and vehicle tools | `upstream/` | Vendored from the author's earlier EV copilot prototype (commit `c84824a`) |

## Evaluation

`evaluate.py` runs 12 local text fixtures (six from the upstream project plus six added cases, including a follow-up and an unsupported question) against the running server with both models loaded, and writes [`docs/evaluation.json`](docs/evaluation.json). Results from the committed run on an NVIDIA RTX 5070 Laptop GPU:

| Check | Result |
|---|---|
| Correct tool sequence | **12 / 12** |
| Expected guide ranked first (queries with a reference source) | **9 / 9** |
| Task checks (topic, expected fact, follow-up memory) | 12 / 12 |
| Answers containing a number not found in the readings, passage or trip arithmetic | 0 / 12 |
| Raw Qwen intent prediction matches the expected topic | 9 / 12 |
| Median server processing time per turn | **43.1 ms** |

Latency is measured inside the server for each turn (routing including the Qwen forward pass, retrieval and composition). It excludes speech recognition, network and playback. The first request of the run took 2.5 s while the GPU warmed up.

**Read these numbers for what they are.** This is a small, local regression fixture, not an independent benchmark. The numeric check compares number strings with known values and cannot detect wrong prose or false associations; it is not a hallucination rate. The 9 / 12 raw model score shows why the rules sit in front of the classifier. Voice was checked separately with two synthetic WAV files (one English, one Mandarin) through Chrome's fake microphone, which confirms the transcript-to-answer flow but says nothing about accuracy on real microphones or accents.

## Quickstart

Requirements: Python 3.10, Node 24, and ideally an NVIDIA GPU with CUDA PyTorch (CPU works, more slowly). About 3.5 GB of disk for the models.

```bash
git clone https://github.com/ms347135/ridge-ev-voice-assistant.git
cd ridge-ev-voice-assistant
```

**1. Python dependencies.** Install the PyTorch build for your platform first (see [pytorch.org](https://pytorch.org/get-started/locally/)), then:

```bash
python -m pip install -r requirements.txt
```

**2. Models.**

```bash
# Qwen2.5-1.5B-Instruct into the standard Hugging Face cache (~3 GB)
huggingface-cli download Qwen/Qwen2.5-1.5B-Instruct
# Whisper tiny into models/whisper (~150 MB)
python scripts/download_speech.py
```

To use a Qwen snapshot elsewhere, set `RIDGE_MODEL=/path/to/snapshot`. If either model is missing the server still starts: text questions are answered by the rules, and the microphone is disabled.

**3. Build the client and start the server.**

```bash
npm ci
npm run build
python -m uvicorn server:app --host 127.0.0.1 --port 8002
```

Open <http://127.0.0.1:8002/>. The Activity view shows when Qwen and Whisper have finished loading. API docs are at <http://127.0.0.1:8002/docs>. Use a single worker: the models sit behind one in-process lock.

For frontend development with hot reload, keep the server running and start Vite on port 5174 (it proxies `/api` to 8002):

```bash
npm run dev
```

The landing page's road film reels are not committed (they are 7–36 MB each). Without them the page shows the still artwork. To rebuild them, see [docs/footage.md](docs/footage.md).

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `RIDGE_MODEL` | Hugging Face cache snapshot | Path to a local Qwen2.5-1.5B-Instruct snapshot |
| `RIDGE_DATABASE_URL` | unset (SQLite) | PostgreSQL DSN for session memory (optional, not verified locally) |
| `RIDGE_DB` | `ridge.sqlite` | SQLite file path |
| `RIDGE_HOURLY_USD` | `1` | Hourly compute price used for the cost estimate in `evaluate.py` |

The server creates `.session-key` (cookie signing secret) and `ridge.sqlite` on first run. Both are git-ignored.

## API

```bash
curl -s -c jar -b jar http://127.0.0.1:8002/api/ask \
  -H 'Content-Type: application/json' \
  -d '{"question": "How far can I drive?", "car": 0}'
```

```json
{
  "answer": "Estimated range is 268 km at 46%. Cabin AC is on. Estimated range can decrease faster when cabin air conditioning is active, ...",
  "lang": "en",
  "topic": "range",
  "tools": ["read_vehicle", "search_manual"],
  "source": {"id": "seal_range_en", "vehicle_model": "Seal", "language": "en", "similarity": "..."},
  "memory": false,
  "model": "Qwen2.5-1.5B-Instruct",
  "prediction": "...",
  "score": "...",
  "trace": "<32-hex OpenTelemetry trace id>",
  "ms": "..."
}
```

Abbreviated. `prediction` and `score` are the raw Qwen intent and its probability, reported for inspection even when the rules decided the topic.

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/ask` | `{"question": str (1–420 chars), "car": 0–2}` → answer, evidence and diagnostics; stored in session memory |
| `POST` | `/api/speech?lang=en\|zh` | Raw little-endian float32 mono PCM at 16 kHz (1–31 s) → `{"text": ...}` |
| `GET` | `/api/session` | Vehicles with simulated state, model runtime status, per-vehicle history, latest evaluation |
| `DELETE` | `/api/history` | Clear all conversations for this session |

Vehicle index: `0` BYD Seal Dynamic Range, `1` BYD Dolphin City EV, `2` BYD Atto 3 Touring (all simulated).

## Project structure

```
.
├── server.py              FastAPI app: sessions, memory store, /api routes, static client
├── engine.py              Rule router, Qwen fallback, retrieval, bilingual answer composer
├── inference.py           Qwen2.5 intent scoring and Whisper transcription
├── evaluate.py            12-case evaluation against a running server → docs/evaluation.json
├── main.jsx               React client (Copilot, Activity, landing)
├── RoadFilm.jsx           Landing-page film player with still-image fallback
├── ridge.css, index.html  Styles and HTML shell
├── public/                Hero artwork (film reels are generated, not committed)
├── tests/test_ridge.py    API tests that run without models
├── scripts/               Model download, media builds and Playwright browser checks
├── docs/                  Evaluation output, footage credits, screenshots
└── upstream/              Vendored EV copilot prototype (vehicle tools, demo data, eval prompts)
```

## Testing

```bash
python -m pytest            # 5 API tests; no models or GPU required
python evaluate.py          # needs the server running with both models loaded
```

The tests cover per-vehicle and per-session memory isolation, input validation, retrieval filtered by vehicle and language, Traditional-to-Simplified Chinese handling, read-only refusal of control requests, safety routing, trip arithmetic and the 30-turn retention limit. CI runs the tests and the production client build on every push.

Browser checks in `scripts/` use Playwright with a local Chrome against a running server on port 8002 (`npm install --no-save playwright` first). Run them from the repository root:

```bash
node scripts/check.cjs                                       # responsive layouts, chat, reload, Mandarin, history clearing
powershell -NoProfile -File scripts/make-voice-fixtures.ps1  # Windows: synthesize EN/ZH WAV fixtures
node scripts/voice-test.cjs                                  # fake-microphone voice round trip and playback
node scripts/contrast.cjs                                    # rendered text contrast on the landing page
```

## Limitations and future work

- **Simulated, read-only.** No telemetry, no vehicle control, three fixed vehicle states and seven sample passages. A real deployment would need verified manufacturer content and a live data source.
- **Small evaluation set.** Twelve local cases cannot establish general language quality, robustness to paraphrase, or safety. A larger held-out bilingual set and real recorded speech would be the next step.
- **Narrow answer space.** Template composition keeps answers grounded but limits coverage to the supported topics; everything else gets an explicit "no verified answer".
- **Whisper tiny** is chosen for speed and is weaker on noisy or accented speech; larger checkpoints or streaming ASR would help.
- **Playback** depends on the browser's installed voices, which may use a remote service in some browsers.
- **Not production hardened.** Single worker, no authentication, no automatic retention cleanup, local-only tracing, no load testing. PostgreSQL support is implemented but was not verified locally.

## Acknowledgements

Vehicle tools, demo data and evaluation prompts in `upstream/` come from the author's earlier EV copilot prototype, which began as the `voice_rag_openaisdk` example in [Shubhamsaboo/awesome-llm-apps](https://github.com/Shubhamsaboo/awesome-llm-apps) (Apache 2.0; see [upstream/NOTICE.md](upstream/NOTICE.md)). Everything outside `upstream/` is MIT-licensed. Models: [Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) (Apache 2.0) and [Whisper tiny](https://huggingface.co/openai/whisper-tiny) (MIT), downloaded separately. Road footage credits and licences are listed in [docs/footage.md](docs/footage.md).

## License

[MIT](LICENSE) © 2026 Malik Saad Nawaz
