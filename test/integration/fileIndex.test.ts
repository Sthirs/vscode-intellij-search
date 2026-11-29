import * as assert from 'assert';
import { promises as fs } from 'fs';
import type { TestApi } from '../../src/extension';
import { getApi, waitFor, ws } from './helpers';

suite('File index', () => {
  let api: TestApi;

  suiteSetup(async () => {
    api = await getApi();
  });

  suiteTeardown(async () => {
    await fs.rm(ws('created-during-build'), { recursive: true, force: true });
    api.index.invalidate();
  });

  test('a build invalidated while running does not publish its index', async () => {
    api.index.invalidate();
    const stale = api.index.getIndex(false);
    api.index.invalidate(); // e.g. files.exclude or the workspace folders changed meanwhile
    await stale;
    assert.strictEqual(api.index.peek(false), undefined, 'the obsolete index must not be served');
    const fresh = await api.index.getIndex(false);
    assert.strictEqual(api.index.peek(false), fresh);
  });

  test('a file created while the first build runs ends up in the index', async () => {
    api.index.invalidate();
    void api.index.getIndex(false);
    await fs.mkdir(ws('created-during-build'), { recursive: true });
    await fs.writeFile(ws('created-during-build', 'late-arrival.txt'), 'x\n');
    await waitFor(async () => {
      await api.index.whenIdle();
      return api.index
        .peek(false)
        ?.entries()
        .some((e) => e.name === 'late-arrival.txt');
    }, 'file created during the build to be indexed');
  });
});
