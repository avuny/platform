#!/usr/bin/env node
// The CLI the workflow and the runner script talk to. It is deliberately
// small and single-purpose: read the app's config, print what the shell
// needs, and write the artifact index. No emulator work happens here —
// that stays in scripts/run-capture.sh, where the device lives.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  ARTIFACT_INDEX,
  artifactName,
  cellDir,
  emptyCells,
  renderIndex,
  type IndexFile,
} from "./artifacts.js";
import {
  CaptureConfigError,
  cellPhases,
  parseCaptureConfigJson,
  phaseLine,
  type CaptureConfig,
} from "./config.js";
import { flowProblems, phaseFlowProblems } from "./flows.js";
import { readUnmeasuredCells, runColdStart, UNMEASURED_CELLS_FILE } from "./cold-start.js";

const usage = `mobile-capture — native capture harness

  mobile-capture validate     --config <path>
  mobile-capture verify-flows --config <path>
  mobile-capture env      --config <path>
  mobile-capture commands --config <path> --phase build|prebuild|seed
  mobile-capture cells    --config <path>
  mobile-capture phases   --config <path> --cell <name>
  mobile-capture cold-start --package <id> --text "<asserted text>" --device-file <path>
                          --cell <name> [--adb <path>] [--timeout-ms <n>]
  mobile-capture index    --config <path> --dir <artifact dir> [--failed <cell,cell>]
                          [--unmeasured <cell,cell>] [--allow-empty]
`;

const flag = (argv: readonly string[], name: string): string | undefined => {
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? undefined : argv[at + 1];
};

const load = (argv: readonly string[]): CaptureConfig => {
  const path = flag(argv, "config");
  if (path === undefined) throw new Error("--config is required");
  return parseCaptureConfigJson(readFileSync(resolve(path), "utf8"));
};

const main = (argv: readonly string[]): number => {
  const command = argv[0];
  if (command === undefined || command === "--help" || command === "-h") {
    process.stdout.write(usage);
    return 0;
  }

  try {
    switch (command) {
      case "validate": {
        const config = load(argv);
        process.stdout.write(
          `ok: ${config.app} — ${config.cells.length} cell(s), ${config.appDir}\n`,
        );
        return 0;
      }
      case "verify-flows": {
        const config = load(argv);
        const problems: string[] = [];
        for (const cell of config.cells) {
          // Every phase flow is verified, not just the entry flow: a
          // completion phase that captures nothing or hides an assertion
          // in a subflow would otherwise pass here and fail (or worse,
          // silently under-capture) on the device.
          cellPhases(cell).forEach((phase, phaseIndex) => {
            const path = resolve(config.appDir, phase.flow);
            let text: string;
            try {
              text = readFileSync(path, "utf8");
            } catch {
              problems.push(`${cell.name}: flow not found at ${config.appDir}/${phase.flow}`);
              return;
            }
            problems.push(
              ...(phaseIndex === 0
                ? flowProblems(cell, text)
                : phaseFlowProblems(cell, phase.flow, text)),
            );
          });
        }
        if (problems.length > 0) {
          process.stderr.write(`${problems.join("\n")}\n`);
          return 1;
        }
        process.stdout.write(
          `ok: ${config.cells.length} cell(s) assert their locale and scheme on the device\n`,
        );
        return 0;
      }
      case "env": {
        const config = load(argv);
        const lines = [
          `CAP_APP=${config.app}`,
          `CAP_APP_DIR=${config.appDir}`,
          `CAP_PACKAGE_NAME=${config.packageName}`,
          `CAP_APK_PATH=${config.apkPath}`,
          `CAP_ARTIFACT_NAME=${artifactName(config)}`,
          `CAP_GRADLE_TASK=${config.gradleTask}`,
        ];
        process.stdout.write(`${lines.join("\n")}\n`);
        return 0;
      }
      case "commands": {
        const config = load(argv);
        const phase = flag(argv, "phase");
        let list: readonly string[] | undefined;
        if (phase === "build") list = config.build;
        else if (phase === "prebuild") list = config.prebuild;
        else if (phase === "seed") list = config.seed === undefined ? [] : [config.seed];
        if (list === undefined) throw new Error("--phase must be build, prebuild or seed");
        process.stdout.write(list.map((entry) => `${entry}\n`).join(""));
        return 0;
      }
      case "cells": {
        const config = load(argv);
        for (const cell of config.cells) {
          process.stdout.write(`${cell.name}\t${cell.locale}\t${cell.scheme}\t${cell.flow}\n`);
        }
        return 0;
      }
      case "phases": {
        const config = load(argv);
        const cellName = flag(argv, "cell");
        if (cellName === undefined) throw new Error("--cell is required");
        const cell = config.cells.find((candidate) => candidate.name === cellName);
        if (cell === undefined) throw new Error(`no cell named "${cellName}" in the config`);
        // One TSV line per phase (see phaseLine for why a hookless
        // phase prints `-`, not an empty field). The runner executes
        // the hook and feeds its KEY=value stdout to the flow as
        // Maestro env; the hook text itself is a command, so it must
        // not contain a tab or newline (config commands never do).
        for (const phase of cellPhases(cell)) {
          process.stdout.write(`${phaseLine(phase)}\n`);
        }
        return 0;
      }
      case "cold-start": {
        const config = load(argv);
        const deviceFile = flag(argv, "device-file");
        const cell = flag(argv, "cell");
        const unmeasuredFile = flag(argv, "unmeasured-file");
        if (deviceFile === undefined) throw new Error("--device-file is required");
        if (cell === undefined) throw new Error("--cell is required");
        if (unmeasuredFile === undefined) throw new Error("--unmeasured-file is required");
        const measurement = runColdStart({
          config,
          cell,
          deviceFile,
          unmeasuredFile,
          adb: flag(argv, "adb") ?? "adb",
          textOverride: flag(argv, "text"),
          timeoutMs: Number(flag(argv, "timeout-ms") ?? 60_000),
        });
        process.stdout.write(
          `${measurement.signInMs === null ? "unmeasured" : "measured"} first-frame=${measurement.firstFrameMs ?? "-"} sign-in=${measurement.signInMs ?? "-"}\n`,
        );
        return 0;
      }
      case "index": {
        const config = load(argv);
        const dir = flag(argv, "dir");
        if (dir === undefined) throw new Error("--dir is required");
        const root = resolve(dir);
        // Cells whose flow failed, so the index can say so. The run exits red
        // either way; the index is what a reviewer reads later, and it must
        // not list a failed cell's images as captures.
        const failed = new Set(
          (flag(argv, "failed") ?? "")
            .split(",")
            .map((name) => name.trim())
            .filter((name) => name.length > 0),
        );
        const found: IndexFile[] = config.cells.map((cell) => {
          const path = join(root, cellDir(cell));
          let files: string[] = [];
          try {
            files = readdirSync(path);
          } catch {
            files = [];
          }
          return { cell, files, failed: failed.has(cell.name) };
        });
        // A cold start the runner could not measure is a warning in the
        // index: the ceiling is the only guard left for that cell, and a
        // silent pass would hide it.
        // Read the shared file the runner's cold-start step writes, so an
        // unmeasured launch cannot be lost between two string formats.
        const unmeasured = [
          ...(flag(argv, "unmeasured") ?? "")
            .split(",")
            .map((name) => name.trim())
            .filter((name) => name.length > 0),
          ...readUnmeasuredCells(join(root, UNMEASURED_CELLS_FILE)),
        ].filter((name, index, all) => all.indexOf(name) === index);
        const markdown = renderIndex(config, found, { unmeasuredColdStart: unmeasured });
        mkdirSync(dirname(join(root, ARTIFACT_INDEX)), { recursive: true });
        writeFileSync(join(root, ARTIFACT_INDEX), markdown, "utf8");
        const empty = emptyCells(found);
        if (empty.length > 0) {
          process.stderr.write(
            `no screenshots produced by: ${empty.join(", ")} — the run does not count as evidence\n`,
          );
          return argv.includes("--allow-empty") ? 0 : 1;
        }
        process.stdout.write(`index written: ${join(root, ARTIFACT_INDEX)}\n`);
        return 0;
      }
      default:
        process.stderr.write(`unknown command: ${command}\n${usage}`);
        return 2;
    }
  } catch (error) {
    if (error instanceof CaptureConfigError) {
      process.stderr.write(`${error.message}\n`);
      return 1;
    }
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
};

process.exitCode = main(process.argv.slice(2));
