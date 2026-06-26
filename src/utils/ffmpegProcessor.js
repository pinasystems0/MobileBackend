const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");
const { promisify } = require("util");

const execAsync = promisify(exec);

const ROOT_DIR = path.resolve(__dirname, "../..");
const OUTPUTS_DIR = path.join(ROOT_DIR, "outputs");

function ensureOutputsDir() {
  if (!fs.existsSync(OUTPUTS_DIR)) {
    fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
  }
}

function ensureInputFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error("Input media file not found.");
  }
}

function q(value) {
  return `"${String(value).replace(/"/g, '\\"')}"`;
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toEnabled(value) {
  if (typeof value === "boolean") return value;
  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "on" || normalized === "true" || normalized === "1" || normalized === "yes";
}

function toPitchSemitone(value) {
  if (value === null || value === undefined) return 0;
  const n = toNumber(value);
  if (n !== null) return n;

  const normalized = String(value).trim().toLowerCase();
  if (normalized === "low") return -2;
  if (normalized === "high") return 2;
  return 0;
}

function parseResolution(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return null;

  const preset = {
    "480p": "854:480",
    "720p": "1280:720",
    "1080p": "1920:1080",
    "1440p": "2560:1440",
    "4k": "3840:2160",
  };
  if (preset[normalized]) return preset[normalized];

  const byX = normalized.match(/^(\d{2,5})x(\d{2,5})$/);
  if (byX) return `${byX[1]}:${byX[2]}`;

  return null;
}

function parseFps(value) {
  if (value === null || value === undefined || value === "") return null;
  const normalized = String(value).toLowerCase().replace("fps", "").trim();
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function parseTimeArg(value) {
  if (value === null || value === undefined || value === "") return null;
  const asString = String(value).trim();
  if (!asString) return null;
  const asNumber = Number(asString);
  if (Number.isFinite(asNumber) && asNumber >= 0) {
    return asNumber.toString();
  }
  if (/^\d{1,2}:\d{1,2}:\d{1,2}(\.\d+)?$/.test(asString)) {
    return asString;
  }
  return null;
}

function normalizeAudioFormat(value) {
  const normalized = String(value || "mp3").trim().toLowerCase();
  if (normalized === "wav") return "wav";
  return "mp3";
}

function normalizeVideoFormat(value) {
  const normalized = String(value || "mp4").trim().toLowerCase();
  if (normalized === "mov") return "mov";
  if (normalized === "mkv") return "mkv";
  if (normalized === "webm") return "webm";
  return "mp4";
}

function outputPathFor(ext) {
  ensureOutputsDir();
  const unique = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  return path.join(OUTPUTS_DIR, `output_${unique}.${ext}`);
}

async function runFfmpeg(argsText) {
  const command = `ffmpeg -y ${argsText}`;
  console.log(`[FFmpeg] Command: ${command}`);
  try {
    const { stdout, stderr } = await execAsync(command, {
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024,
    });

    if (stdout && stdout.trim()) {
      console.log(`[FFmpeg] stdout: ${stdout}`);
    }
    if (stderr && stderr.trim()) {
      // FFmpeg writes progress to stderr even on success
      console.log(`[FFmpeg] stderr: ${stderr}`);
    }
  } catch (error) {
    const details = error?.stderr || error?.message || "Unknown FFmpeg error";
    console.error(`[FFmpeg] Execution failed: ${details}`);
    throw new Error(`FFmpeg processing failed: ${details}`);
  }
}

async function processAudioFFmpeg(filePath, params = {}) {
  console.log("[FFmpeg Audio] Received params:", JSON.stringify(params, null, 2));
  ensureInputFile(filePath);

  const outputExt = normalizeAudioFormat(params.format || "mp3");

  const outputPath = outputPathFor(outputExt);
  const filters = [];


  const speed = toNumber(params.speed);
  if (speed && Math.abs(speed - 1) > 0.01) {
    const clamped = Math.max(0.5, Math.min(2.0, speed));
    filters.push(`atempo=${clamped.toFixed(2)}`);
  }

  // Volume
  const vol = toNumber(params.volume);
  if (vol && Math.abs(vol - 1) > 0.01) {
    filters.push(`volume=${vol.toFixed(2)}`);
  }

  // Pitch slider (semitones = 12*(pitch-1))
  const sliderPitchSemitone = toNumber(params.pitch) ? 12 * (toNumber(params.pitch) - 1) : toPitchSemitone(params.pitch);
  if (Math.abs(sliderPitchSemitone) > 0.001) {
    const pitchFactor = Math.pow(2, sliderPitchSemitone / 12);
    filters.push(`asetrate=44100*${pitchFactor.toFixed(5)}`, "aresample=44100");
  }


  if (toEnabled(params.noiseReduction)) {
    filters.push("afftdn");
  }


  const trimStart = parseTimeArg(params.trimStart);
  const trimEnd = parseTimeArg(params.trimEnd);

  const ffmpegArgs = [];
  if (trimStart) ffmpegArgs.push(`-ss ${trimStart}`);
  ffmpegArgs.push(`-i ${q(filePath)}`, "-vn");
  if (trimEnd) ffmpegArgs.push(`-to ${trimEnd}`);

  if (filters.length > 0) {
    ffmpegArgs.push(`-af ${q(filters.join(","))}`);
  }


  if (outputExt === "wav") {
    ffmpegArgs.push("-acodec pcm_s16le -ar 44100 -ac 2");
  } else {
    ffmpegArgs.push("-codec:a libmp3lame -b:a 192k");
  }


  ffmpegArgs.push(q(outputPath));

  await runFfmpeg(ffmpegArgs.join(" "));

  if (!fs.existsSync(outputPath)) {
    throw new Error("FFmpeg completed but output audio file is missing.");
  }

  return outputPath;
}

async function processVideoFFmpeg(filePath, params = {}) {
  console.log("[FFmpeg Video] Received params:", JSON.stringify(params, null, 2));
  ensureInputFile(filePath);

  const outputExt = normalizeVideoFormat(params.format || "mp4");

  const outputPath = outputPathFor(outputExt);
  const videoFilters = [];


  const resolution = parseResolution(params.resolution);
  if (resolution) {
    videoFilters.push(`scale=${resolution}:force_original_aspect_ratio=decrease`);
  }


  const fps = parseFps(params.fps);
  if (fps) {
    videoFilters.push(`fps=${fps}`);
  }

  // Brightness/Contrast
  const brightness = toNumber(params.brightness);
  const contrast = toNumber(params.contrast);
  if (brightness !== null || contrast !== null) {
    const b = brightness !== null ? brightness.toFixed(2) : '0';
    const c = contrast !== null ? contrast.toFixed(2) : '1';
    videoFilters.push(`eq=brightness=${b}:contrast=${c}:gamma=1`);
  }

  // Blur
  const blurSigma = toNumber(params.blur);
  if (blurSigma && blurSigma > 0) {
    videoFilters.push(`gblur=sigma=${(blurSigma/2.5).toFixed(2)}`);
  }


  const speed = toNumber(params.speed);
  if (speed && speed > 0 && Math.abs(speed - 1) > 0.01) {
    const setpts = (1 / speed).toFixed(4);
    videoFilters.push(`setpts=${setpts}*PTS`);
  }

  const trimStart = parseTimeArg(params.trimStart);
  const trimEnd = parseTimeArg(params.trimEnd);

  // Fade
  const fadeIn = toNumber(params.fadeIn);
  const fadeOut = toNumber(params.fadeOut);
  if (fadeIn && fadeIn > 0) videoFilters.push(`fade=t=in:st=0:d=${fadeIn}`);
  if (fadeOut && fadeOut > 0) videoFilters.push(`fade=t=out:st=N-${fadeOut}:d=${fadeOut}`);

  const ffmpegArgs = [];
  if (trimStart) ffmpegArgs.push(`-ss ${trimStart}`);
  ffmpegArgs.push(`-i ${q(filePath)}`);
  if (trimEnd) ffmpegArgs.push(`-to ${trimEnd}`);


  if (videoFilters.length > 0) {
    ffmpegArgs.push(`-vf ${q(videoFilters.join(","))}`);
  }

  ffmpegArgs.push("-c:v libx264 -preset medium -crf 23 -c:a aac -b:a 128k -movflags +faststart");

  ffmpegArgs.push(q(outputPath));

  await runFfmpeg(ffmpegArgs.join(" "));

  if (!fs.existsSync(outputPath)) {
    throw new Error("FFmpeg completed but output video file is missing.");
  }

  return outputPath;
}

module.exports = {
  processAudioFFmpeg,
  processVideoFFmpeg,
};
