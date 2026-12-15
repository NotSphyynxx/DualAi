import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { MEDIA_KINDS, MOTIONS, TRANSITIONS, type Project } from '../../shared/ipc';

const idSchema = z.uuid();
const nameSchema = z.string().trim().min(1).max(120);

// Fields added after the first version have defaults, so older files still open.
export const projectSchema = z.object({
  version: z.literal(1),
  id: idSchema,
  name: nameSchema,
  description: z.string().default(''),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  media: z
    .array(
      z.object({
        id: idSchema,
        kind: z.enum(MEDIA_KINDS),
        name: z.string(),
        // A plain file name: an edited project.json must not point outside its folder.
        file: z.string().regex(/^[\w-]+\.\w+$/),
      }),
    )
    .default([]),
  plan: z
    .object({
      hook: z.string(),
      script: z.string(),
      shots: z.array(
        z.object({
          id: z.string(),
          durationSeconds: z.number(),
          description: z.string(),
          geminiPrompt: z.string(),
        }),
      ),
    })
    .nullable()
    .default(null),
  clips: z.record(z.string(), idSchema).default({}),
  edit: z
    .array(
      z.object({
        shotId: z.string(),
        start: z.number(),
        end: z.number(),
        motion: z.enum(MOTIONS),
        transition: z.enum(TRANSITIONS),
        caption: z.string(),
      }),
    )
    .nullable()
    .default(null),
  sound: z
    .object({ music: idSchema.nullable(), voice: idSchema.nullable() })
    .default({ music: null, voice: null }),
}) satisfies z.ZodType<Project>;

/**
 * One folder per project: <root>/<id>/project.json, with its media files next to it.
 * Ids are checked as UUIDs before touching the disk, so they can't escape the root.
 */
export class ProjectStore {
  private readonly pending = new Map<string, Promise<unknown>>();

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
    const file = path.join(this.folder(id), 'project.json');
    return projectSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  }

  async create(name: string, description = ''): Promise<Project> {
    const now = new Date().toISOString();
    return this.write({
      version: 1,
      id: randomUUID(),
      name,
      description,
      createdAt: now,
      updatedAt: now,
      media: [],
      plan: null,
      clips: {},
      edit: null,
      sound: { music: null, voice: null },
    });
  }

  /** Runs changes to one project in order, so a download can't overwrite a UI edit. */
  update(id: string, change: (project: Project) => Partial<Project>): Promise<Project> {
    const run = async (): Promise<Project> => {
      const project = await this.get(id);
      return this.write({ ...project, ...change(project), updatedAt: new Date().toISOString() });
    };
    const result = (this.pending.get(id) ?? Promise.resolve()).then(run, run);
    this.pending.set(id, result);
    return result;
  }

  async remove(id: string): Promise<void> {
    await rm(this.folder(id), { recursive: true, force: true });
  }

  folder(id: string): string {
    return path.join(this.root, idSchema.parse(id));
  }

  /** Writes to a temp file then renames, so a crash can't leave a half-written project. */
  private async write(input: Project): Promise<Project> {
    const project = projectSchema.parse(input);
    const file = path.join(this.folder(project.id), 'project.json');
    const temp = `${file}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(temp, JSON.stringify(project, null, 2), 'utf8');
    await rename(temp, file);
    return project;
  }
}
