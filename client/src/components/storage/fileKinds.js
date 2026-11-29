// File-kind classifier used everywhere the browser needs to know whether to
// stream pixels, render a media player, or hand off to the text editor.
// Keep the regexes coarse — the real server returns bytes, this module only
// decides UI affordances.

const IMG_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const VID_EXT = /\.(mp4|webm|mov|m4v)$/i;
const AUD_EXT = /\.(mp3|wav|ogg|m4a|flac|aac)$/i;
const TXT_EXT = /\.(txt|md|markdown|json|ya?ml|toml|csv|tsv|log|env|ini|conf|html|css|js|jsx|ts|tsx|py|sh|bash|rs|go|sql|xml|tex)$/i;
const MD_EXT  = /\.(md|markdown)$/i;

export const KIND = {
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  TEXT:  'text',
  OTHER: 'other',
};

export function classify(key) {
  if (!key) return KIND.OTHER;
  if (VID_EXT.test(key)) return KIND.VIDEO;
  if (IMG_EXT.test(key)) return KIND.IMAGE;
  if (AUD_EXT.test(key)) return KIND.AUDIO;
  if (TXT_EXT.test(key)) return KIND.TEXT;
  return KIND.OTHER;
}

export function isMedia(kind) {
  return kind === KIND.IMAGE || kind === KIND.VIDEO;
}

export function isEditable(kind) {
  return kind === KIND.TEXT;
}

export function isMarkdown(key) {
  return MD_EXT.test(key || '');
}

export function readableContentType(kind, key) {
  if (kind === KIND.IMAGE) return 'image/*';
  if (kind === KIND.VIDEO) return 'video/*';
  if (kind === KIND.AUDIO) return 'audio/*';
  if (kind === KIND.TEXT)  return 'text/*';
  return '*/*';
}

export const FILE_EXT_LABELS = {
  jpg: 'JPG', jpeg: 'JPEG', png: 'PNG', gif: 'GIF', webp: 'WebP',
  svg: 'SVG', avif: 'AVIF', bmp: 'BMP',
  mp4: 'MP4', webm: 'WebM', mov: 'MOV', m4v: 'M4V',
  mp3: 'MP3', wav: 'WAV', ogg: 'OGG', m4a: 'M4A', flac: 'FLAC',
  txt: 'TXT', md: 'MD', markdown: 'MD', json: 'JSON',
  yml: 'YAML', yaml: 'YAML', toml: 'TOML', csv: 'CSV', tsv: 'TSV',
  log: 'LOG', env: 'ENV', ini: 'INI', conf: 'CONF',
  html: 'HTML', css: 'CSS', js: 'JS', jsx: 'JSX', ts: 'TS', tsx: 'TSX',
  py: 'Python', sh: 'Shell', bash: 'Shell', rs: 'Rust', go: 'Go',
  sql: 'SQL', xml: 'XML', tex: 'TeX',
};

export function extOf(key) {
  const m = String(key || '').toLowerCase().match(/\.([a-z0-9]{1,6})$/);
  return m ? m[1] : '';
}

export function extLabel(key) {
  const e = extOf(key);
  return (FILE_EXT_LABELS[e] || e.toUpperCase());
}
