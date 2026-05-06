import Dexie, { type Table } from "dexie";
import type { EditorProject } from "./types";

type StoredProject = {
  id: string;
  project: EditorProject;
  updatedAt: number;
};

type StoredBlob = {
  key: string;
  blob: Blob;
  name: string;
  mimeType: string;
  createdAt: number;
};

class VidltDatabase extends Dexie {
  projects!: Table<StoredProject, string>;
  blobs!: Table<StoredBlob, string>;

  constructor() {
    super("vidlt-local-editor");
    this.version(1).stores({
      projects: "id, updatedAt",
      blobs: "key, createdAt",
    });
  }
}

export const db = new VidltDatabase();

export async function saveProject(project: EditorProject) {
  await db.projects.put({ id: project.id, project, updatedAt: project.updatedAt });
}

export async function loadLatestProject() {
  const row = await db.projects.orderBy("updatedAt").last();
  return row?.project ?? null;
}

export async function saveBlob(blob: Blob, name: string, mimeType: string) {
  const key = `blob_${crypto.randomUUID()}`;
  await db.blobs.put({ key, blob, name, mimeType, createdAt: Date.now() });
  return key;
}

export async function loadBlob(key: string) {
  return (await db.blobs.get(key))?.blob ?? null;
}
