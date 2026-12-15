import { z } from 'zod';
import { editSchema } from '../edit';
import { ASSISTANT_IDS, MEDIA_KINDS, type Project } from '../types';
import { request, transaction } from './database';

const idSchema = z.uuid();

// Give every field added later a default, so saved projects still open.
export const projectSchema = z.object({
  version: z.literal(1),
  id: idSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(5000),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  media: z.array(z.object({ id: idSchema, kind: z.enum(MEDIA_KINDS), name: z.string() })),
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
    .nullable(),
  clips: z.record(z.string(), idSchema),
  reviewed: z.boolean().default(false),
  // An edit saved by an older version is simply made again.
  edit: editSchema.nullable().catch(null),
  checked: z.boolean().default(false),
  request: z.string().max(2000).default(''),
  notes: z.array(z.object({ from: z.enum(ASSISTANT_IDS), text: z.string() })).default([]),
  chats: z.partialRecord(z.enum(ASSISTANT_IDS), z.url({ protocol: /^https$/ })).default({}),
  sound: z.object({ music: idSchema.nullable(), voice: idSchema.nullable() }),
}) satisfies z.ZodType<Project>;

export interface NewMedia {
  id: string;
  blob: Blob;
}

/** Projects and their files. A file never changes once saved, and goes when nothing lists it. */
export class ProjectStore {
  constructor(private readonly database: Promise<IDBDatabase>) {}

  /** Most recently updated first. Unreadable projects are skipped, never deleted. */
  async list(): Promise<Project[]> {
    const saved = await transaction(
      await this.database,
      'readonly',
      ({ projects }): Promise<unknown[]> => request(projects.getAll()),
    );
    return saved
      .flatMap((item) => {
        const { data, error } = projectSchema.safeParse(item);
        if (error) console.warn('Skipping an unreadable project:', error);
        return data ? [data] : [];
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Project> {
    return transaction(await this.database, 'readonly', async ({ projects }) =>
      projectSchema.parse(await request(projects.get(id))),
    );
  }

  async create(name: string, description: string): Promise<Project> {
    const now = new Date().toISOString();
    const project = projectSchema.parse({
      version: 1,
      id: crypto.randomUUID(),
      name,
      description,
      createdAt: now,
      updatedAt: now,
      media: [],
      plan: null,
      clips: {},
      reviewed: false,
      edit: null,
      checked: false,
      request: '',
      notes: [],
      chats: {},
      sound: { music: null, voice: null },
    } satisfies Project);
    await transaction(await this.database, 'readwrite', ({ projects }) =>
      request(projects.add(project, project.id)),
    );
    return project;
  }

  /** Changes a project and its files together. Simultaneous updates run one after the other. */
  async update(
    id: string,
    change: (project: Project) => Partial<Project>,
    added?: NewMedia,
  ): Promise<Project> {
    return transaction(await this.database, 'readwrite', async ({ projects, media }) => {
      const before = projectSchema.parse(await request(projects.get(id)));
      const updatedAt = new Date().toISOString();
      const after = projectSchema.parse({ ...before, ...change(before), updatedAt });
      if (added) await request(media.put(added.blob, added.id));
      const kept = new Set(after.media.map((item) => item.id));
      for (const item of before.media) if (!kept.has(item.id)) await request(media.delete(item.id));
      await request(projects.put(after, id));
      return after;
    });
  }

  async remove(id: string): Promise<void> {
    await transaction(await this.database, 'readwrite', async ({ projects, media }) => {
      const { data } = projectSchema.safeParse(await request(projects.get(id)));
      for (const item of data?.media ?? []) await request(media.delete(item.id));
      await request(projects.delete(id));
    });
  }

  async readMedia(mediaId: string): Promise<Blob> {
    const blob: unknown = await transaction(await this.database, 'readonly', ({ media }) =>
      request(media.get(mediaId)),
    );
    if (!(blob instanceof Blob)) throw new Error(`Unknown media ${mediaId}`);
    return blob;
  }
}
