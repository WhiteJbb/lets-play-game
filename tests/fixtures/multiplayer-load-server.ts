import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import os from "node:os";
import { multiplayerFixture } from "./multiplayer.ts";
const f = await multiplayerFixture(125);
const lag = monitorEventLoopDelay({ resolution: 10 });
lag.enable();
let utilization = performance.eventLoopUtilization();
process.send?.({
  ready: true,
  url: f.url,
  cookies: f.cookies,
  machine: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: os.cpus()[0]?.model,
    reportedCpus: os.cpus().length,
    availableParallelism: os.availableParallelism(),
    memoryGiB: os.totalmem() / 2 ** 30,
    note: "shared managed cloud; cgroup quota not exposed; no external-network capacity inference",
  },
});
process.on("message", async (m: { kind: string }) => {
  if (m.kind === "reset") {
    lag.reset();
    utilization = performance.eventLoopUtilization();
    process.send?.({ reset: true });
  } else if (m.kind === "metrics") {
    process.send?.({
      metrics: {
        eventLoopMs: {
          p50: lag.percentile(50) / 1e6,
          p95: lag.percentile(95) / 1e6,
          p99: lag.percentile(99) / 1e6,
          max: lag.max / 1e6,
        },
        utilization: performance.eventLoopUtilization(utilization).utilization,
        rssMiB: process.memoryUsage().rss / 2 ** 20,
        heapMiB: process.memoryUsage().heapUsed / 2 ** 20,
      },
    });
  } else if (m.kind === "stop") {
    lag.disable();
    await f.stop();
    process.exit(0);
  }
});
