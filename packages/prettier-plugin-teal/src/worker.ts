import { spawn } from "node:child_process";
import { Socket } from "node:net";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./parse.lua", import.meta.url));

function start(lua: string, tl: string, config: string) {
  const child = spawn(lua, [script, tl, "--worker"]);
  const lines = createInterface({ input: child.stdout });
  let stderr = "";
  // Idle workers must not delay CLI exit. While a request is pending the
  // referenced timeout keeps Node alive until a response or failure.
  child.unref();
  for (const pipe of child.stdio) if (pipe instanceof Socket) pipe.unref();
  let pending: { resolve: (line: string) => void; reject: (error: Error) => void } | undefined;
  let timer: NodeJS.Timeout | undefined;
  function stop(error: Error) {
    clearTimeout(timer);
    pending?.reject(error);
    pending = undefined;
    if (worker?.child === child) worker = undefined;
    child.kill();
  }
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-8192);
  });
  child.on("error", stop);
  child.stdin.on("error", stop);
  lines.on("error", stop);
  child.on("close", () => stop(new Error(stderr.trim() || "parse.lua exited unexpectedly")));
  lines.on("line", (line) => {
    if (!pending) return;
    clearTimeout(timer);
    pending.resolve(line);
    pending = undefined;
    timer = setTimeout(() => stop(new Error("idle")), 5000).unref();
  });
  function request(text: string, file: string, timeout: number) {
    return new Promise<string>((resolve, reject) => {
      clearTimeout(timer);
      timer = setTimeout(() => stop(new Error(`${file}: parse.lua did not finish in ${timeout / 1000} s`)), timeout);
      pending = { resolve, reject };
      child.stdin.write(`${Buffer.byteLength(file)} ${Buffer.byteLength(text)}\n${file}${text}`);
    });
  }
  return { config, child, request, stop };
}

// One in-flight request keeps memory bounded even for concurrent prettier.format calls.
let worker: ReturnType<typeof start> | undefined;
let queue = Promise.resolve();
export function parseAsync(text: string, file: string, interpreters: string[], tl: string, timeout: number) {
  const result = queue.then(async () => {
    const config = JSON.stringify([process.cwd(), interpreters, tl]);
    if (worker && worker.config !== config) worker.stop(new Error("configuration changed"));
    if (worker) return worker.request(text, file, timeout);
    for (const lua of interpreters) {
      worker = start(lua, tl, config);
      try {
        return await worker.request(text, file, timeout);
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      }
    }
    return undefined;
  });
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
