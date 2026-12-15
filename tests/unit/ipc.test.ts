import { describe, expect, it } from 'vitest';
import { ipcPayloads } from '../../src/main/ipcSchemas';
import { resolveUiFile } from '../../src/main/uiPath';
import { IPC, PANE_LAYOUTS } from '../../src/shared/ipc';

describe('IPC payload validation', () => {
  it('has a schema for every channel and nothing else', () => {
    expect(Object.keys(ipcPayloads).sort()).toEqual(Object.values(IPC).sort());
  });

  it.each(PANE_LAYOUTS)('accepts layout %s', (layout) => {
    expect(ipcPayloads[IPC.setLayout].parse(layout)).toBe(layout);
  });

  it.each([undefined, null, 'full', 1, { layout: 'split' }, ['split']])(
    'rejects layout %j',
    (layout) => {
      expect(ipcPayloads[IPC.setLayout].safeParse(layout).success).toBe(false);
    },
  );

  it('rejects unexpected payloads on channels that take none', () => {
    expect(ipcPayloads[IPC.listProjects].safeParse({ path: '/' }).success).toBe(false);
  });
});

describe('resolveUiFile', () => {
  it('maps UI files', () => {
    expect(resolveUiFile('/ui-root', 'app://ui/assets/a.js')).toMatch(/ui-root.assets.a\.js$/);
  });

  it.each([
    'app://ui/..%2f..%2fetc/passwd',
    'app://ui/%2e%2e%2fsecret',
    'app://other/index.html',
    'app://ui/%E0%A4%A',
  ])('rejects %s', (url) => {
    expect(resolveUiFile('/ui-root', url)).toBeNull();
  });
});
