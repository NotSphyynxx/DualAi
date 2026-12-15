import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { Project } from '../../shared/ipc';

const idSchema = z.uuid();
const nameSchema = z.string().trim().min(1).max(120);

export const projectSchema = z.object({
  version: z.literal(1),
  id: idSchema,
  name: nameSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}) satisfies z.ZodType<Project>;

/**
 * One folder per project: <root>/<id>/project.json. Media files will sit next to the JSON.
 * Ids are checked as UUIDs before touching the disk, so they can't escape the root.
 */
export class ProjectStore {
  constructor(private readonly root: string) {}

  /** Most recently updated first. Unreadable projects are skipped, never deleted. */
  async list(): Promise<Project[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const ids = entries
      .filter((entry) => entry.isDirectory() && idSchema.safeParse(entry.name).success)
      .map((entry) => entry.name);
    const projects = await Promise.all(
      ids.map((id) =>
        this.get(id).catch((error: unknown) => {
          console.warn(`Skipping unreadable project ${id}:`, error);
          return null;
        }),
      ),
    );
    return projects
      .filter((project) => project !== null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Project> {
    return projectSchema.parse(JSON.parse(await readFile(this.file(id), 'utf8')));
  }

  async create(name: string): Promise<Project> {
    const now = new Date().toISOString();
    return this.write({ version: 1, id: randomUUID(), name, createdAt: now, updatedAt: now });
  }

  async rename(id: string, name: string): Promise<Project> {
    const project = await this.get(id);
    return this.write({ ...project, name, updatedAt: new Date().toISOString() });
  }

  async remove(id: string): Promise<void> {
    await rm(path.dirname(this.file(id)), { recursive: true, force: true });
  }

  private file(id: string): string {
    return path.join(this.root, idSchema.parse(id), 'project.json');
  }

  /** Writes to a temp file then renames, so a crash can't leave a half-written project. */
  private async write(input: Project): Promise<Project> {
    const project = projectSchema.parse(input);
    const file = this.file(project.id);
    const temp = `${file}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(temp, JSON.stringify(project, null, 2), 'utf8');
    await rename(temp, file);
    return project;
  }
}
