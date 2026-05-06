import { AtSign, Clapperboard, Monitor, Smartphone, Video } from "lucide-react";

export type ScenePreset = {
  id: string;
  label: string;
  width: number;
  height: number;
  category: "Video" | "Cinematic" | "Social" | "Device";
};

export const SCENE_PRESETS: ScenePreset[] = [
  { id: "short-9-16", label: "Short-form 9:16", width: 1080, height: 1920, category: "Video" },
  { id: "long-16-9", label: "Long-form 16:9", width: 1920, height: 1080, category: "Video" },
  { id: "square-1-1", label: "Square video 1:1", width: 1080, height: 1080, category: "Video" },
  { id: "vertical-4-5", label: "Vertical post 4:5", width: 1080, height: 1350, category: "Video" },
  { id: "ultrawide-21-9", label: "Ultrawide 21:9", width: 1920, height: 823, category: "Cinematic" },
  { id: "cinemascope-239", label: "CinemaScope 2.39:1", width: 1920, height: 803, category: "Cinematic" },
  { id: "dci-4k", label: "DCI 4K 17:9", width: 4096, height: 2160, category: "Cinematic" },
  { id: "anamorphic-2-1", label: "Anamorphic 2.00:1", width: 1920, height: 960, category: "Cinematic" },
  { id: "instagram-post", label: "Instagram post", width: 1080, height: 1350, category: "Social" },
  { id: "twitter-post", label: "Twitter / X post", width: 1200, height: 675, category: "Social" },
  { id: "linkedin-post", label: "LinkedIn post", width: 1200, height: 628, category: "Social" },
  { id: "facebook-post", label: "Facebook post", width: 1200, height: 630, category: "Social" },
  { id: "iphone-16", label: "iPhone 16", width: 393, height: 852, category: "Device" },
  { id: "iphone-17", label: "iPhone 17", width: 402, height: 874, category: "Device" },
  { id: "iphone-16-plus", label: "iPhone 16 Plus / Max", width: 430, height: 932, category: "Device" },
  { id: "iphone-17-pro-max", label: "iPhone 17 Pro Max", width: 440, height: 956, category: "Device" },
  { id: "android", label: "Android", width: 412, height: 917, category: "Device" },
  { id: "ipad", label: "iPad", width: 834, height: 1194, category: "Device" },
  { id: "laptop", label: "Laptop", width: 1440, height: 900, category: "Device" },
  { id: "desktop", label: "Desktop", width: 1440, height: 1024, category: "Device" },
];

export const SCENE_CATEGORIES = [
  { id: "Video", icon: Video },
  { id: "Cinematic", icon: Clapperboard },
  { id: "Social", icon: AtSign },
  { id: "Device", icon: Monitor },
] as const;

export const DEFAULT_SCENE_PRESET = SCENE_PRESETS[1];

export function iconForScenePreset(preset: ScenePreset) {
  return preset.category === "Device" && preset.height > preset.width ? Smartphone : SCENE_CATEGORIES.find((category) => category.id === preset.category)?.icon ?? Video;
}
