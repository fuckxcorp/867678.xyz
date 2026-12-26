import { initDns } from "./dnsleak";
import { initInfo } from "./clientinfo";
import { initIp } from "./ipchecker";
import { initSpeed, cancelActiveSpeedtest } from "./speedtest";
import { initWebrtc } from "./webrtc";
import {
  cancelBackgroundNetworkTasks,
  runBackgroundNetworkTask,
} from "./network";

document.addEventListener("astro:before-swap", () => {
  bootGeneration += 1;
  cancelActiveSpeedtest();
  cancelBackgroundNetworkTasks();
});

let bootGeneration = 0;

const bindCopyIp = (): void => {
  document
    .querySelectorAll<HTMLButtonElement>("[data-copy-ip]")
    .forEach((btn) => {
      if (btn.dataset.copyBound === "true") return;
      btn.dataset.copyBound = "true";
      let timer: number | undefined;
      btn.addEventListener("click", async () => {
        const value = btn.textContent?.trim() ?? "";
        if (!value || value === "获取中…" || value === "不可用") return;
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          return;
        }
        if (timer !== undefined) window.clearTimeout(timer);
        btn.dataset.copied = "true";
        timer = window.setTimeout(() => {
          delete btn.dataset.copied;
        }, 1400);
      });
    });
};

const boot = () => {
  const trigger = document.getElementById("run-speedtest");
  if (!trigger || trigger.dataset.moitoolsBooted) return;
  trigger.dataset.moitoolsBooted = "true";

  const generation = ++bootGeneration;
  initInfo();
  void initIp();
  initSpeed();
  bindCopyIp();

  // Run WebRTC and DNS probes concurrently so IPv6/STUN timeouts never block DNS
  runBackgroundNetworkTask(async (signal) => {
    if (generation !== bootGeneration) return;
    await initWebrtc(signal);
  });
  runBackgroundNetworkTask(async (signal) => {
    if (generation !== bootGeneration) return;
    await initDns(signal);
  });
};

document.addEventListener("astro:page-load", boot);
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
