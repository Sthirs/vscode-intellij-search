// Vendors IntelliJ IDEA's New UI icons (Apache-2.0, JetBrains/intellij-community) and generates the
// "IntelliJ New UI" file icon theme. Dev-only: run `node scripts/fetch-intellij-icons.mjs` and commit
// the output. See docs/adr/0010-intellij-icon-theme.md.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** intellij-community commit the icons are taken from. Bump deliberately. */
const COMMIT = '48ec0f2e3379be5f08ccb6d235b4d0b3845a594f';
const BASE = `https://raw.githubusercontent.com/JetBrains/intellij-community/${COMMIT}/platform/icons/src/expui`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const themeDir = join(root, 'media', 'icon-theme');
const iconsDir = join(themeDir, 'icons');

/** Theme icon id → upstream path below `expui/`, without `.svg`. */
const ICONS = {
  folder: 'nodes/folder',
  module: 'nodes/module',
  folderGithub: 'nodes/folderGithub',
  excludeRoot: 'nodes/excludeRoot',
  text: 'fileTypes/text',
  archive: 'fileTypes/archive',
  c: 'fileTypes/c',
  cpp: 'fileTypes/cpp',
  csharp: 'fileTypes/Csharp',
  css: 'fileTypes/css',
  csv: 'fileTypes/csv',
  docker: 'fileTypes/docker',
  editorConfig: 'fileTypes/editorConfig',
  font: 'fileTypes/font',
  gradle: 'fileTypes/gradle',
  graphql: 'fileTypes/graphql',
  groovy: 'fileTypes/groovy',
  h: 'fileTypes/h',
  html: 'fileTypes/html',
  http: 'fileTypes/http',
  ignored: 'fileTypes/ignored',
  image: 'fileTypes/image',
  java: 'fileTypes/java',
  javaScript: 'fileTypes/javaScript',
  jenkins: 'fileTypes/jenkins',
  json: 'fileTypes/json',
  jupyter: 'fileTypes/jupyter',
  markdown: 'fileTypes/markdown',
  patch: 'fileTypes/patch',
  properties: 'fileTypes/properties',
  shell: 'fileTypes/shell',
  sql: 'fileTypes/sql',
  terraform: 'fileTypes/terraform',
  toml: 'fileTypes/toml',
  typeScript: 'fileTypes/typeScript',
  vue: 'fileTypes/vue',
  xml: 'fileTypes/xml',
  yaml: 'fileTypes/yaml',
};

/** Extra icons used outside the theme (Explorer toolbar), written to media/. */
const MEDIA = { locate: 'general/locate' };

const FILE_EXTENSIONS = {
  archive: ['zip', 'tar', 'gz', 'tgz', 'jar', '7z'],
  c: ['c'],
  cpp: ['cpp', 'cc', 'cxx', 'hpp'],
  csharp: ['cs'],
  css: ['css'],
  csv: ['csv', 'tsv'],
  font: ['ttf', 'otf', 'woff', 'woff2'],
  gradle: ['gradle', 'gradle.kts'],
  graphql: ['graphql', 'gql'],
  groovy: ['groovy'],
  h: ['h'],
  html: ['html', 'htm'],
  http: ['http', 'rest'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'ico', 'webp', 'bmp'],
  java: ['java'],
  javaScript: ['js', 'mjs', 'cjs', 'jsx'],
  json: ['json', 'jsonc', 'json5'],
  jupyter: ['ipynb'],
  markdown: ['md', 'markdown'],
  patch: ['patch', 'diff'],
  properties: ['properties'],
  shell: ['sh', 'bash', 'zsh'],
  sql: ['sql'],
  terraform: ['tf', 'tfvars'],
  text: ['txt', 'log'],
  toml: ['toml'],
  typeScript: ['ts', 'mts', 'cts', 'tsx'],
  vue: ['vue'],
  xml: ['xml'],
  yaml: ['yaml', 'yml'],
};

const FILE_NAMES = {
  docker: ['dockerfile', 'containerfile'],
  editorConfig: ['.editorconfig'],
  ignored: ['.gitignore', '.dockerignore', '.npmignore', '.prettierignore', '.eslintignore', '.vscodeignore'],
  jenkins: ['jenkinsfile'],
};

const LANGUAGE_IDS = {
  css: ['css'],
  docker: ['dockerfile'],
  html: ['html'],
  java: ['java'],
  javaScript: ['javascript', 'javascriptreact'],
  json: ['json', 'jsonc'],
  markdown: ['markdown'],
  shell: ['shellscript'],
  sql: ['sql'],
  typeScript: ['typescript', 'typescriptreact'],
  xml: ['xml'],
  yaml: ['yaml'],
};

const FOLDER_NAMES = { folderGithub: ['.github'], excludeRoot: ['node_modules'] };

/** Downloads one SVG and prepends where it came from (not every upstream file has a licence header). */
async function download(upstream) {
  const res = await fetch(`${BASE}/${upstream}.svg`);
  if (!res.ok) throw Object.assign(new Error(`${upstream}.svg: HTTP ${res.status}`), { status: res.status });
  const svg = (await res.text()).trim();
  // The icons ship in the VSIX: refuse anything that is not a plain SVG.
  if (!/<svg[\s>]/i.test(svg) || /<script|\son\w+\s*=/i.test(svg)) throw new Error(`${upstream}.svg: unexpected content`);
  const source = `<!-- From JetBrains/intellij-community@${COMMIT.slice(0, 10)}:platform/icons/src/expui/${upstream}.svg (Apache License 2.0, see NOTICE). -->`;
  return `${source}\n${svg}\n`;
}

/** Downloads the light and dark variant; falls back to the light one when there is no `_dark`. */
async function fetchPair(id, upstream, dir) {
  const light = await download(upstream);
  let dark = light;
  try {
    dark = await download(`${upstream}_dark`);
  } catch (err) {
    // Only a missing file means "no dark variant"; anything else must fail the refresh.
    if (err.status !== 404) throw err;
    console.warn(`no dark variant for ${upstream}, using the light one`);
  }
  // Downloading these SVGs from the pinned upstream commit is this script's purpose; download() validates them.
  // codeql[js/http-to-file-access]
  await writeFile(join(dir, `${id}.svg`), light);
  // codeql[js/http-to-file-access]
  await writeFile(join(dir, `${id}_dark.svg`), dark);
}

function invert(table) {
  const out = {};
  for (const [id, keys] of Object.entries(table)) for (const k of keys) out[k] = id;
  return out;
}

/** Maps every id in an association object to its `_light` icon definition. */
function lightOf(assoc) {
  return Object.fromEntries(Object.entries(assoc).map(([k, id]) => [k, `${id}_light`]));
}

await rm(iconsDir, { recursive: true, force: true });
await mkdir(iconsDir, { recursive: true });
await Promise.all([
  ...Object.entries(ICONS).map(([id, upstream]) => fetchPair(id, upstream, iconsDir)),
  ...Object.entries(MEDIA).map(([id, upstream]) => fetchPair(id, upstream, join(root, 'media'))),
]);

const iconDefinitions = {};
for (const id of Object.keys(ICONS)) {
  iconDefinitions[id] = { iconPath: `./icons/${id}_dark.svg` };
  iconDefinitions[`${id}_light`] = { iconPath: `./icons/${id}.svg` };
}

const assoc = {
  file: 'text',
  folder: 'folder',
  folderExpanded: 'folder',
  rootFolder: 'module',
  rootFolderExpanded: 'module',
  folderNames: invert(FOLDER_NAMES),
  folderNamesExpanded: invert(FOLDER_NAMES),
  fileExtensions: invert(FILE_EXTENSIONS),
  fileNames: invert(FILE_NAMES),
  languageIds: invert(LANGUAGE_IDS),
};

const light = Object.fromEntries(
  Object.entries(assoc).map(([k, v]) => [k, typeof v === 'string' ? `${v}_light` : lightOf(v)]),
);

const theme = { hidesExplorerArrows: false, iconDefinitions, ...assoc, light };
await writeFile(join(themeDir, 'intellij-new-ui.json'), `${JSON.stringify(theme, null, 2)}\n`);
console.log(`wrote ${Object.keys(ICONS).length} icons and the theme from intellij-community@${COMMIT.slice(0, 10)}`);
