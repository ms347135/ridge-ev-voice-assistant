import React, { useRef, useState, useEffect } from "react";

const portraitQuery = "(max-aspect-ratio: 4/5)";
const reduceQuery = "(prefers-reduced-motion: reduce)";
const preference = () =>
  !matchMedia(reduceQuery).matches &&
  !navigator.connection?.saveData &&
  sessionStorage.getItem("ridge-film") !== "paused";

export function RoadFilm({ t, Arrow }) {
  const video = useRef(null),
    current = useRef(0),
    bars = useRef([]),
    pending = useRef(null);
  const [portrait, setPortrait] = useState(
    () => matchMedia(portraitQuery).matches,
  );
  const [playing, play] = useState(preference),
    [loaded, load] = useState(preference),
    [scene, choose] = useState(0),
    [failed, fail] = useState(false);
  const [fullHD, setFullHD] = useState(
    () =>
      !navigator.connection?.saveData &&
      sessionStorage.getItem("ridge-original-quality") !== "hd",
  );
  const source =
    "/drive" +
    (portrait ? "-portrait" : "") +
    (fullHD ? "-1080p" : "") +
    ".mp4";
  function changeQuality(next) {
    pending.current = video.current?.currentTime ?? 0;
    sessionStorage.setItem("ridge-original-quality", next ? "1080p" : "hd");
    setFullHD(next);
  }
  const scenes = portrait
    ? [
        t("Open fields", "旷野"),
        t("Mountain pass", "山隘"),
        t("Forest crossing", "穿越森林"),
      ]
    : [
        t("Mountain pass", "山隘"),
        t("On the circuit", "赛道"),
        t("Open fields", "旷野"),
      ];
  function update(el) {
    const index = Math.min(2, Math.floor(el.currentTime / 6));
    if (index !== current.current) {
      current.current = index;
      choose(index);
    }
    bars.current.forEach((bar, i) =>
      bar?.style.setProperty(
        "--played",
        Math.min(1, Math.max(0, el.currentTime / 6 - i)),
      ),
    );
  }
  useEffect(() => {
    const aspect = matchMedia(portraitQuery),
      motion = matchMedia(reduceQuery);
    function change() {
      pending.current = video.current?.currentTime ?? 0;
      setPortrait(aspect.matches);
    }
    function reduce() {
      if (motion.matches) {
        play(false);
        load(false);
        pending.current = null;
        choose(0);
        current.current = 0;
      }
    }
    aspect.addEventListener("change", change);
    motion.addEventListener("change", reduce);
    return () => {
      aspect.removeEventListener("change", change);
      motion.removeEventListener("change", reduce);
    };
  }, []);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let alive = true;
    function sync() {
      if (document.hidden || !playing) el.pause();
      else
        el.play().catch((err) => {
          // Decode and network errors are handled by onError, which retries in HD.
          if (alive && err.name === "NotAllowedError") play(false);
        });
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", sync);
      el.pause();
    };
  }, [playing, loaded, source, failed]);
  function toggle() {
    load(true);
    sessionStorage.setItem("ridge-film", playing ? "paused" : "play");
    play(!playing);
  }
  function seek(i) {
    const el = video.current;
    if (el?.readyState) {
      el.currentTime = 6 * i;
      update(el);
    } else {
      pending.current = 6 * i;
      load(true);
    }
  }
  return (
    <section className="land">
      <picture>
        <source media={portraitQuery} srcSet="/ridge-mobile.webp" />
        <img
          src="/ridge.webp"
          alt=""
          width="1672"
          height="941"
          fetchPriority="high"
        />
      </picture>
      {loaded && !failed && (
        <video
          key={source}
          ref={video}
          aria-hidden="true"
          muted
          playsInline
          loop
          disablePictureInPicture
          preload="auto"
          src={source}
          onError={() => {
            if (fullHD) {
              changeQuality(false);
              return;
            }
            fail(true);
            play(false);
          }}
          onLoadedMetadata={(e) => {
            if (pending.current !== null) {
              e.currentTarget.currentTime = pending.current;
              pending.current = null;
            }
          }}
          onLoadedData={(e) => {
            e.currentTarget.classList.add("ready");
            update(e.currentTarget);
          }}
          onTimeUpdate={(e) => update(e.currentTarget)}
        />
      )}
      <header>
        <h1>{t("Talk to your EV.", "和你的电车对话。")}</h1>
        <p>
          {t(
            "Explore range, charging and tire pressure with a simulated EV. Ask in English or Mandarin.",
            "用中文或英语询问模拟车辆的续航、充电和胎压。",
          )}
        </p>
      </header>
      <section className="launch">
        <a className="primary" href="#assistant">
          {t("Open copilot", "打开助手")} <Arrow />
        </a>
      </section>
      <footer>
        {!failed ? (
          <section
            className="transport"
            aria-label={t("Road film controls", "影片控制")}
          >
            <button
              type="button"
              className="playback"
              onClick={toggle}
              aria-label={
                playing
                  ? t("Pause film", "暂停影片")
                  : t("Play film", "播放影片")
              }
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  d={playing ? "M5 4h3v12H5zm7 0h3v12h-3z" : "M6 3l11 7L6 17z"}
                />
              </svg>
            </button>
            {loaded && (
              <>
                <output aria-live="off">0{scene + 1}</output>
                {scenes.map((name, i) => (
                  <button
                    type="button"
                    className="chapter"
                    key={i}
                    onClick={() => seek(i)}
                    aria-label={name}
                    aria-current={scene === i ? "true" : undefined}
                  >
                    <i ref={(node) => (bars.current[i] = node)} />
                  </button>
                ))}
                <small key={scenes[scene]}>{scenes[scene]}</small>
              </>
            )}
          </section>
        ) : (
          <b>{t("EV Voice Copilot", "电动车语音助手")}</b>
        )}
        {loaded && !failed && (
          <button
            className="quality"
            type="button"
            onClick={() => changeQuality(!fullHD)}
            aria-label={
              fullHD
                ? t("1080p · Switch to HD", "1080p · 切换至高清")
                : t("HD · Switch to 1080p", "高清 · 切换至1080p")
            }
            title={
              fullHD
                ? t("Switch to HD", "切换至高清")
                : t("Switch to 1080p", "切换至1080p")
            }
          >
            {fullHD ? "1080p" : "HD"}
          </button>
        )}
        <a href="#activity">
          {t("Explore the system", "查看系统")} <Arrow />
        </a>
      </footer>
    </section>
  );
}
