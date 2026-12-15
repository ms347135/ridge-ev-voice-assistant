import { RoadFilm } from "./RoadFilm";
import { flushSync } from "react-dom";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import "@astryxdesign/theme-neutral/theme.css";
import "@astryxdesign/theme-neutral/fonts.css";
import { Button } from "@astryxdesign/core/Button";
import "./ridge.css";
function Wave() {
  return (
    <svg
      width="42"
      height="38"
      viewBox="0 0 44 38"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M3 23v4m6-12v12m6-20v20m6-14v14m6-9v9m6-16v16m6-7v7" />
    </svg>
  );
}
function Arrow() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path d="M3 12h17m-7-7 7 7-7 7" />
    </svg>
  );
}
async function api(path, options) {
  const r = await fetch("/api/" + path, options);
  if (!r.ok) throw Error("Request failed " + r.status);
  return r.json();
}
const read = (k, d) => localStorage.getItem(k) ?? d;
function App() {
  const [page, setPage] = useState(location.hash),
    [cn, setCn] = useState(read("lang", "en") === "zh"),
    [data, setData] = useState(null),
    [car, setCar] = useState(Number(read("vehicle", 0))),
    [q, write] = useState(""),
    [busy, setBusy] = useState(""),
    [err, error] = useState(""),
    [speaking, play] = useState(""),
    [recording, record] = useState(false);
  const mic = useRef(),
    end = useRef(),
    input = useRef(),
    clear = useRef();
  const t = (a, b) => (cn ? b : a),
    lang = t("en", "zh"),
    home = !["#assistant", "#activity"].includes(page);
  const vehicle = data?.cars[car],
    turns = data?.history[car] || [];
  const stop = () => {
    window.speechSynthesis?.cancel();
    play("");
  };
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [cn]);
  useEffect(() => {
    const change = () => {
      stop();
      if (mic.current) mic.current(true);
      const destination = location.hash;
      const commit = () => {
        flushSync(() => {
          setPage(destination);
          error("");
        });
        window.scrollTo(0, 0);
        document.querySelector("#ridge")?.focus({ preventScroll: true });
      };
      if (
        document.startViewTransition &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        document.startViewTransition(commit);
      else commit();
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    let active = true,
      timer;
    async function load() {
      try {
        const d = await api("session");
        if (!active) return;
        error((old) =>
          old.includes("Retrying") || old.includes("重试…") ? "" : old,
        );
        setData((old) =>
          old ? { ...old, runtime: d.runtime, evaluation: d.evaluation } : d,
        );
        if (Object.values(d.runtime).includes("loading"))
          timer = setTimeout(load, 2400);
      } catch {
        if (active) {
          error(t("Connection lost. Retrying…", "连接中断，正在重试…"));
          timer = setTimeout(load, 4000);
        }
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [page]);
  useEffect(() => {
    if (page === "#assistant" && turns.length)
      end.current?.scrollIntoView({ block: "nearest" });
  }, [turns.length, page, busy, car]);
  async function ask(text) {
    if (!text.trim() || busy || recording || !vehicle) return;
    stop();
    error("");
    setBusy(text);
    try {
      const result = await api("ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, car }),
      });
      setData((prev) => ({
        ...prev,
        history: prev.history.map((h, i) =>
          i === car ? [...h, result].slice(-30) : h,
        ),
      }));
      write("");
    } catch {
      error(
        t(
          "Could not send. Check the local server and retry.",
          "无法发送，请检查本地服务后重试。",
        ),
      );
    } finally {
      setBusy("");
      requestAnimationFrame(() =>
        input.current?.focus({ preventScroll: true }),
      );
    }
  }
  async function listen() {
    if (recording) {
      mic.current?.();
      return;
    }
    stop();
    error("");
    let stream, ctx;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (location.hash !== "#assistant") {
        stream.getTracks().forEach((x) => x.stop());
        return;
      }
      ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      const source = ctx.createMediaStreamSource(stream),
        processor = ctx.createScriptProcessor(4096, 1, 1),
        chunks = [];
      processor.onaudioprocess = (e) =>
        chunks.push(e.inputBuffer.getChannelData(0).slice());
      source.connect(processor);
      processor.connect(ctx.destination);
      record(true);
      const timer = setTimeout(() => mic.current?.(), 29000);
      mic.current = async (discard = false) => {
        mic.current = null;
        clearTimeout(timer);
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((x) => x.stop());
        ctx.close();
        record(false);
        if (discard) return;
        setBusy(t("Transcribing…", "正在转写…"));
        try {
          const samples = new Float32Array(chunks.length * 4096);
          chunks.forEach((x, i) => samples.set(x, i * 4096));
          const res = await api("speech?lang=" + lang, {
            method: "POST",
            body: samples,
          });
          write(res.text);
          requestAnimationFrame(() => input.current?.focus());
        } catch {
          error(
            t(
              "No clear speech received. Try again or type a question.",
              "未识别到清晰语音。请重试或输入问题。",
            ),
          );
        } finally {
          setBusy("");
        }
      };
    } catch {
      stream?.getTracks().forEach((x) => x.stop());
      ctx?.close();
      error(
        t(
          "Microphone unavailable. Allow access or type instead.",
          "无法使用麦克风，请允许访问或输入问题。",
        ),
      );
    }
  }
  function speak(r) {
    stop();
    if (speaking === r.id) return;
    if (!window.speechSynthesis) {
      error(t("Speech playback is unavailable.", "不支持语音播放。"));
      return;
    }
    const u = new SpeechSynthesisUtterance(r.answer);
    u.lang = r.lang === "zh" ? "zh-CN" : "en-US";
    u.onend = () => play("");
    u.onerror = (e) => {
      play("");
      if (!["canceled", "interrupted"].includes(e.error))
        error(
          t(
            "Install a browser voice for this language.",
            "请安装相应语言的语音包。",
          ),
        );
    };
    play(r.id);
    speechSynthesis.speak(u);
  }
  const examples = [
    t("How far can I drive?", "还能开多少公里？"),
    t("What about a 180 km trip?", "开180公里还剩多少续航？"),
    t("Check tire pressure", "查询胎压"),
  ];
  const report = data?.evaluation;
  const metrics = {
    "Task checks": "任务检查",
    "Tool sequence": "工具调用顺序",
    "Top source": "首条检索命中",
    "Raw model topic": "模型原始分类",
    "Median latency": "响应中位时间",
    "Estimated compute": "估算计算成本",
    "Unsupported number rate": "无依据数字比例",
  };
  return (
    <main tabIndex={-1} id="ridge" className={home ? "home" : "app"}>
      <nav aria-label={t("Main", "主导航")}>
        <a className="logo" href="#">
          <Wave />
          Ridge
        </a>
        <a
          href="#assistant"
          aria-current={page === "#assistant" ? "page" : undefined}
        >
          {t("Copilot", "助手")}
        </a>
        <a
          href="#activity"
          aria-current={page === "#activity" ? "page" : undefined}
        >
          {t("Activity", "记录")}
        </a>
        <button
          className="lang"
          disabled={recording || !!busy}
          onClick={() => {
            stop();
            setCn(!cn);
            error("");
          }}
        >
          {t("中文", "EN")}
        </button>
      </nav>
      {home ? (
        <RoadFilm t={t} Arrow={Arrow} />
      ) : !vehicle ? (
        <p role="status">{err || t("Loading vehicles…", "正在加载车辆…")}</p>
      ) : (
        <>
          <section className="work" data-page={page.slice(1)}>
            <aside>
              <label>
                {t("Simulated vehicle", "模拟车辆")}
                <select
                  value={car}
                  disabled={!!busy || recording}
                  onChange={(e) => {
                    stop();
                    write("");
                    error("");
                    setCar(+e.target.value);
                    localStorage.setItem("vehicle", e.target.value);
                  }}
                >
                  {data.cars.map((c, i) => (
                    <option value={i} key={i}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <figure key={car} aria-hidden="true">
                <svg viewBox="0 0 300 155" fill="none">
                  {Array.from({ length: 51 }, (_, i) => (
                    <path
                      key={i}
                      style={{ "--tick": i }}
                      transform={"rotate(" + (-85 + i * 3.4) + " 150 150)"}
                      stroke={
                        i * 2 <= vehicle.soc ? "var(--rust)" : "var(--line)"
                      }
                      strokeWidth="3.6"
                      d={i % 5 ? "M150 17v15" : "M150 13v23"}
                    />
                  ))}
                  <text
                    x="150"
                    y="120"
                    fontSize="48"
                    textAnchor="middle"
                    fill="var(--ink)"
                  >
                    {vehicle.soc}%
                  </text>
                  <text
                    x="150"
                    y="146"
                    fontSize="15"
                    textAnchor="middle"
                    fill="var(--quiet)"
                  >
                    {t("State of charge", "剩余电量")}
                  </text>
                </svg>
              </figure>
              <dl>
                {[
                  [
                    t("Estimated range", "预计续航"),
                    vehicle.estimated_range_km + " km",
                  ],
                  [t("Battery", "电量"), vehicle.soc + "%"],
                  [
                    t("Charging", "充电"),
                    vehicle.plug_connected
                      ? t("Interrupted", "已中断")
                      : t("Unplugged", "未连接"),
                  ],
                  [
                    t("Outside", "室外温度"),
                    vehicle.outside_temperature_c + " °C",
                  ],
                ].map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt>{k}</dt>
                    <dd key={v}>{v}</dd>
                  </React.Fragment>
                ))}
              </dl>
              <small>
                {t(
                  "Demo readings and sample guides only. No connection to a real car.",
                  "仅供演示，使用模拟数据和示例指南，未连接真实车辆。",
                )}
              </small>
            </aside>
            {page === "#assistant" ? (
              <section className="chat">
                <section className="thread" aria-live="polite">
                  {!turns.length && !busy && (
                    <header>
                      <Wave />
                      <h1>
                        {t("What would you like to know?", "你想了解什么？")}
                      </h1>
                      <p>
                        {t(
                          "Speak or type a question in English or Mandarin.",
                          "用中文或英语提问，支持语音和文字。",
                        )}
                      </p>
                      {examples.map((x) => (
                        <button
                          key={x}
                          disabled={recording}
                          onClick={() => ask(x)}
                        >
                          {x}
                          <Arrow />
                        </button>
                      ))}
                    </header>
                  )}
                  {turns.map((r) => (
                    <article key={r.id} lang={r.lang}>
                      <h2>{r.question}</h2>
                      <p>{r.answer}</p>
                      <section className="actions">
                        <button onClick={() => speak(r)} disabled={recording}>
                          {speaking === r.id
                            ? t("Stop", "停止")
                            : t("Read aloud", "朗读")}
                        </button>
                        <a href="#activity">{r.ms} ms ↗</a>
                      </section>
                      <details>
                        <summary>
                          {t("Evidence", "依据")} ·{" "}
                          {r.source
                            ? r.source.title
                            : t("Response details", "回答详情")}
                        </summary>
                        {r.source && (
                          <blockquote>
                            {r.source.content}
                            <cite>
                              {r.source.source_name} · {t("demo", "演示")}
                            </cite>
                          </blockquote>
                        )}
                        <small>
                          {r.tools.join(" → ") ||
                            t("No tool called", "未调用工具")}{" "}
                          {r.memory &&
                            t(" · Used last topic", " · 使用上次话题")}
                        </small>
                      </details>
                    </article>
                  ))}
                  {busy && <p role="status">{busy} …</p>}
                  <footer ref={end} />
                </section>
                {err && <p role="alert">{err}</p>}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    ask(q);
                  }}
                >
                  <button
                    type="button"
                    className="mic"
                    disabled={!!busy || data.runtime.speech !== "Whisper tiny"}
                    aria-pressed={recording}
                    aria-label={
                      recording
                        ? t("Stop recording", "停止录音")
                        : t("Record question", "录音")
                    }
                    onClick={listen}
                  >
                    <Wave />
                  </button>
                  <input
                    ref={input}
                    aria-label={t("Question", "问题")}
                    value={q}
                    maxLength={420}
                    disabled={recording || !!busy}
                    placeholder={
                      recording
                        ? t("Listening… tap to stop", "录音中，点击停止")
                        : t("Ask Ridge…", "向 Ridge 提问…")
                    }
                    onChange={(e) => write(e.target.value)}
                  />
                  <button
                    className="send"
                    aria-label={t("Send", "发送")}
                    disabled={recording || !!busy || !q.trim()}
                  >
                    <Arrow />
                  </button>
                </form>
                <small>
                  {data.runtime.speech === "Whisper tiny"
                    ? t(
                        "Voice input in English · Review the transcript before sending.",
                        "中文语音输入 · 发送前请确认转写内容。",
                      )
                    : data.runtime.speech === "loading"
                      ? t("Loading speech model…", "正在加载语音模型…")
                      : t(
                          "Voice input unavailable · Text is ready",
                          "语音不可用，可使用文字输入",
                        )}
                </small>
              </section>
            ) : (
              <section className="activity">
                <h1>{t("Activity", "活动记录")}</h1>
                <p>
                  {data.runtime.router} · {data.runtime.speech} · {data.storage}
                </p>
                <small>{data.runtime.device}</small>
                {report && (
                  <section className="summary">
                    <p>
                      {t("Task checks", "任务检查")}{" "}
                      <b>{report.results["Task checks"]}</b> ·{" "}
                      {t("Median latency", "响应中位时间")}{" "}
                      <b>{report.results["Median latency"]}</b>
                    </p>
                    <details>
                      <summary>
                        {t("Evaluation", "评测")} · {report.count}{" "}
                        {t("cases", "个用例")}
                      </summary>
                      <dl>
                        {Object.entries(report.results).map(([k, v]) => (
                          <React.Fragment key={k}>
                            <dt>{cn ? metrics[k] || k : k}</dt>
                            <dd key={v}>{v}</dd>
                          </React.Fragment>
                        ))}
                      </dl>
                      <p>
                        {t(
                          report.note,
                          "本地测试包含六条原项目示例。按每小时 " +
                            (report.hourly ?? 1) +
                            " 美元估算计算成本。数字核验不代表总体幻觉率。",
                        )}
                      </p>
                    </details>
                  </section>
                )}
                <h2>{t("Recent requests", "最近的请求")}</h2>
                {!turns.length && (
                  <p>
                    {t("No requests for this vehicle yet.", "该车辆暂无记录。")}{" "}
                    <a href="#assistant">{t("Ask Ridge", "提问")} ↗</a>
                  </p>
                )}
                {[...turns].reverse().map((r) => (
                  <details key={r.id}>
                    <summary>
                      {r.question} · {r.ms} ms
                    </summary>
                    <p>{r.answer}</p>
                    <p>
                      {r.model} → {r.prediction || "—"} · {r.tokens}{" "}
                      {t("tokens", "词元")}
                    </p>
                    <p>
                      {r.tools.join(" → ") || "—"} · {r.source?.id}
                    </p>
                    <small>
                      {t("Trace", "追踪编号")} {r.trace}
                    </small>
                  </details>
                ))}
                {err && <p role="alert">{err}</p>}
                <Button
                  variant="secondary"
                  label={t("Clear all conversations", "清空全部记录")}
                  isDisabled={!!busy || !data.history.some((x) => x.length)}
                  onClick={() => clear.current.showModal()}
                />
                <dialog ref={clear}>
                  <h2>
                    {t(
                      "Delete conversations for all vehicles?",
                      "删除全部车辆的对话？",
                    )}
                  </h2>
                  <button onClick={() => clear.current.close()}>
                    {t("Cancel", "取消")}
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await api("history", { method: "DELETE" });
                        setData({ ...data, history: [[], [], []] });
                      } catch {
                        error(t("Could not clear history.", "无法清除记录。"));
                      }
                      clear.current.close();
                    }}
                  >
                    {t("Delete", "删除")}
                  </button>
                </dialog>
              </section>
            )}
          </section>
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(
  <Theme theme={neutralTheme} mode="light">
    <App />
  </Theme>,
);
