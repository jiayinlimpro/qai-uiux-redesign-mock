import * as api from './api';
import { resetMockDb, setMockLatency } from './mock/store';

beforeAll(() => setMockLatency(0));
beforeEach(() => resetMockDb());

const asFile = async (blob: Blob, change: (j: Record<string, unknown>) => void, name: string) => {
  const json = JSON.parse(await blob.text()) as Record<string, unknown>;
  change(json);
  return new File([JSON.stringify(json)], name, { type: 'application/json' });
};

describe('QAI updates (D122)', () => {
  it('an update downloads in the background; restarting installs it, but not while an AI run is running', async () => {
    expect(await api.getAppVersion()).toEqual({ version: '3.0.0' });
    expect((await api.simulateUpdateReady()).updateReady).toBe('3.1.0');
    // Sample run #14 is running with AI (BR-UPDATE-03); qcfixer.com is connected, so it is named with Sam's run code (D131).
    await expect(api.restartToUpdate()).rejects.toThrow('Run ST-14 is running. Restart QAI to update when it finishes.');
    const running = (await api.listRuns('p-qcfixer')).find((r) => r.state === 'running' && !r.manual)!;
    await api.stopRun(running.id);
    expect(await api.restartToUpdate()).toEqual({ version: '3.1.0' });
    expect(await api.getAppVersion()).toEqual({ version: '3.1.0' });
  });

  it('BR-UPDATE-02: files say which QAI made them; a file in a newer format is refused whole', async () => {
    const exported = JSON.parse(await (await api.exportProject('p-hrms')).text()) as Record<string, unknown>;
    expect(exported).toMatchObject({ format: 'qai-project', version: 1, qaiVersion: '3.0.0' });
    const newer = await asFile(await api.exportProject('p-hrms'), (j) => ((j.version = 2), (j.qaiVersion = '3.4.0')), 'hrms.json');
    const before = (await api.listProjects()).length;
    await expect(api.importProject(newer, 'copy')).rejects.toThrow('This project file is from a newer QAI (3.4.0). Update QAI to import it.');
    await expect(api.importProject(newer, 'copy')).rejects.toBeInstanceOf(api.InvalidFileError);
    expect((await api.listProjects()).length).toBe(before);
    const backup = await asFile(await api.backUpEverything(), (j) => (j.version = 2), 'backup.json');
    await expect(api.restoreFromBackup(backup)).rejects.toThrow('This backup is from a newer QAI (3.0.0). Update QAI to import it.');
  });
});

describe('screenshots on this computer (D123, BR-KEEP-01)', () => {
  it('counts every screenshot of every run here (each browser too); nothing is removed', async () => {
    const use = await api.getStorageUse();
    expect(use.screenshots).toBeGreaterThan(0);
    expect(use.bytes).toBe(use.screenshots * 150 * 1024);
  });
});
