import { useEffect, useRef, useState } from "react";
import { Score, sixteenth, type Scene } from "./score";

function preference() {
  try {
    return localStorage.getItem("boxing-sound") !== "off";
  } catch {
    return true;
  }
}
export function useSound() {
  const [sound, setSound] = useState(preference);
  const [failed, setFailed] = useState(false);
  const audio = useRef<Score | null>(null);
  const context = useRef<AudioContext | null>(null);
  const scene = useRef<Scene>("menu");
  const enabled = useRef(sound);
  function unlock() {
    if (!enabled.current || document.hidden) return;
    try {
      if (!context.current) {
        const ctx = new AudioContext();
        context.current = ctx;
        audio.current = new Score(ctx);
      }
      if (context.current.state !== "running")
        void context.current.resume().catch(() => setFailed(true));
    } catch {
      setFailed(true);
    }
  }
  function toggle() {
    const on = !enabled.current;
    enabled.current = on;
    setSound(on);
    try {
      localStorage.setItem("boxing-sound", on ? "on" : "off");
    } catch {
      /* Private browsing */
    }
    if (on) {
      unlock();
      audio.current?.cue(880);
    } else {
      window.speechSynthesis?.cancel();
      void context.current?.suspend();
    }
  }
  useEffect(() => {
    let n = 0,
      next = 0;
    const schedule = () => {
      const s = audio.current;
      if (!s || !enabled.current || s.ctx.state !== "running") return;
      if (next < s.ctx.currentTime) next = s.ctx.currentTime + 0.015;
      while (next < s.ctx.currentTime + 0.15) {
        s.tick(n++, next, scene.current);
        next += sixteenth;
      }
    };
    const id = setInterval(schedule, 45);
    const visibility = () => {
      if (document.hidden) {
        window.speechSynthesis?.cancel();
        void context.current?.suspend();
      } else if (context.current) unlock();
    };
    const gesture = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-sound]"))
        return;
      unlock();
    };
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("click", gesture, true);
    document.addEventListener("keydown", gesture, true);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("click", gesture, true);
      document.removeEventListener("keydown", gesture, true);
      void context.current?.close();
      context.current = null;
      audio.current = null;
    };
  }, []);
  return { audio, sound, scene, toggle, failed };
}
