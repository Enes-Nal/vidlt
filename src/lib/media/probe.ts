import type { AssetKind, EditorAsset } from "@/lib/editor/types";
import { saveBlob } from "@/lib/editor/db";

function getKind(file: File): AssetKind | null {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  return null;
}

function probeImage(url: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = url;
  });
}

function probeMedia(url: string, kind: "video" | "audio") {
  return new Promise<{ width: number; height: number; duration: number; poster?: string }>(
    (resolve, reject) => {
      const media = document.createElement(kind);
      media.preload = "metadata";
      media.muted = true;
      media.onloadedmetadata = () => {
        const result = {
          width: kind === "video" ? (media as HTMLVideoElement).videoWidth : 0,
          height: kind === "video" ? (media as HTMLVideoElement).videoHeight : 0,
          duration: Number.isFinite(media.duration) ? media.duration : 8,
        };

        if (kind === "video") {
          media.currentTime = Math.min(0.15, Math.max(0, result.duration - 0.1));
        } else {
          resolve(result);
        }
      };
      media.onseeked = () => {
        try {
          const canvas = document.createElement("canvas");
          const video = media as HTMLVideoElement;
          canvas.width = Math.max(1, video.videoWidth);
          canvas.height = Math.max(1, video.videoHeight);
          canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
          resolve({
            width: video.videoWidth,
            height: video.videoHeight,
            duration: Number.isFinite(video.duration) ? video.duration : 8,
            poster: canvas.toDataURL("image/jpeg", 0.72),
          });
        } catch {
          resolve({
            width: (media as HTMLVideoElement).videoWidth,
            height: (media as HTMLVideoElement).videoHeight,
            duration: Number.isFinite(media.duration) ? media.duration : 8,
          });
        }
      };
      media.onerror = () => reject(new Error(`Could not read ${kind} metadata`));
      media.src = url;
    },
  );
}

function fakeWaveform(seed: number, length = 120) {
  return Array.from({ length }, (_, index) => {
    const value = Math.sin(index * 0.37 + seed) * 0.5 + Math.sin(index * 0.11) * 0.28;
    return Math.max(0.08, Math.min(1, Math.abs(value)));
  });
}

async function probeWaveform(file: File, samples = 120) {
  const AudioContextConstructor =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextConstructor) return fakeWaveform(file.size % 17, samples);

  const audioContext = new AudioContextConstructor();
  try {
    const buffer = await audioContext.decodeAudioData(await file.arrayBuffer());
    const channelCount = Math.max(1, buffer.numberOfChannels);
    const blockSize = Math.max(1, Math.floor(buffer.length / samples));

    return Array.from({ length: samples }, (_, sampleIndex) => {
      const start = sampleIndex * blockSize;
      const end = Math.min(buffer.length, start + blockSize);
      let peak = 0;

      for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
        const data = buffer.getChannelData(channelIndex);
        for (let index = start; index < end; index += 1) {
          peak = Math.max(peak, Math.abs(data[index] ?? 0));
        }
      }

      return Math.max(0.04, Math.min(1, peak));
    });
  } catch {
    return fakeWaveform(file.size % 17, samples);
  } finally {
    await audioContext.close().catch(() => undefined);
  }
}

export async function fileToAsset(file: File): Promise<EditorAsset | null> {
  const kind = getKind(file);
  if (!kind) return null;

  const objectUrl = URL.createObjectURL(file);
  const blobKey = await saveBlob(file, file.name, file.type);
  let width = 0;
  let height = 0;
  let duration = kind === "image" ? 5 : 8;
  let poster: string | undefined;
  let waveform: number[] | undefined;

  if (kind === "image") {
    const metadata = await probeImage(objectUrl);
    width = metadata.width;
    height = metadata.height;
  } else {
    const metadata = await probeMedia(objectUrl, kind);
    width = metadata.width;
    height = metadata.height;
    duration = metadata.duration;
    poster = metadata.poster;
    waveform = await probeWaveform(file);
  }

  return {
    id: crypto.randomUUID(),
    name: file.name,
    kind,
    mimeType: file.type,
    blobKey,
    objectUrl,
    duration,
    width,
    height,
    poster,
    waveform,
  };
}

export function isWebExportSupported() {
  return typeof window !== "undefined" && "VideoEncoder" in window && "VideoDecoder" in window;
}
