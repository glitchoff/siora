import {
	File,
	FileArchive,
	FileAudio,
	FileCode,
	FileIcon,
	FileImage,
	FileJson,
	FileSpreadsheet,
	FileText,
	FileVideo,
} from "lucide-react";

export const EXT_MAP: Record<string, { icon: typeof FileIcon }> = {
	pdf: { icon: FileIcon },
	png: { icon: FileImage },
	jpg: { icon: FileImage },
	jpeg: { icon: FileImage },
	gif: { icon: FileImage },
	webp: { icon: FileImage },
	svg: { icon: FileImage },
	avif: { icon: FileImage },
	mp4: { icon: FileVideo },
	webm: { icon: FileVideo },
	mov: { icon: FileVideo },
	mp3: { icon: FileAudio },
	wav: { icon: FileAudio },
	ogg: { icon: FileAudio },
	m4a: { icon: FileAudio },
	flac: { icon: FileAudio },
	aac: { icon: FileAudio },
	html: { icon: FileCode },
	htm: { icon: FileCode },
	js: { icon: FileCode },
	mjs: { icon: FileCode },
	ts: { icon: FileCode },
	tsx: { icon: FileCode },
	jsx: { icon: FileCode },
	py: { icon: FileCode },
	ipynb: { icon: FileCode },
	json: { icon: FileJson },
	txt: { icon: FileText },
	md: { icon: FileText },
	csv: { icon: FileSpreadsheet },
	tsv: { icon: FileSpreadsheet },
	xlsx: { icon: FileSpreadsheet },
	xls: { icon: FileSpreadsheet },
	docx: { icon: FileText },
	pptx: { icon: FileText },
	doc: { icon: FileText },
	ppt: { icon: FileText },
	css: { icon: FileCode },
	xml: { icon: FileCode },
	yaml: { icon: FileCode },
	yml: { icon: FileCode },
	zip: { icon: FileArchive },
	tar: { icon: FileArchive },
	gz: { icon: FileArchive },
	log: { icon: FileText },
	c: { icon: FileCode },
	h: { icon: FileCode },
	cpp: { icon: FileCode },
	cc: { icon: FileCode },
	cxx: { icon: FileCode },
	hpp: { icon: FileCode },
	hh: { icon: FileCode },
	rs: { icon: FileCode },
	go: { icon: FileCode },
	java: { icon: FileCode },
	sh: { icon: FileCode },
};

export const IMAGE_EXTS = new Set([
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"svg",
	"avif",
]);
export const VIDEO_EXTS = new Set(["mp4", "webm", "mov"]);
export const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac"]);
export const CODE_EXTS = new Set([
	"js",
	"mjs",
	"ts",
	"tsx",
	"jsx",
	"py",
	"ipynb",
	"css",
	"xml",
	"yaml",
	"yml",
	"json",
	"txt",
	"c",
	"h",
	"cpp",
	"cc",
	"cxx",
	"hpp",
	"hh",
	"rs",
	"go",
	"java",
	"kt",
	"rb",
	"php",
	"swift",
	"cs",
	"sh",
]);
export const CSV_EXTS = new Set(["csv", "tsv"]);
export const MARKDOWN_EXTS = new Set(["md", "markdown"]);
export const OFFICE_EXTS = new Set([
	"doc",
	"docx",
	"ppt",
	"pptx",
	"xls",
	"xlsx",
]);
/** Plain-text extensions not covered by CODE_EXTS that should still render inline.
 *  `makefile`/`dockerfile`/`editorconfig` are here because those filenames have
 *  no real extension — `split('.').pop()` yields the name itself. */
export const TEXT_EXTS = new Set([
	"log",
	"env",
	"ini",
	"toml",
	"sh",
	"bash",
	"zsh",
	"rss",
	"tex",
	"conf",
	"cfg",
	"properties",
	"sql",
	"graphql",
	"gql",
	"gitignore",
	"makefile",
	"dockerfile",
	"editorconfig",
]);

export const PREVIEW_SIZE_CAP = 5 * 1024 * 1024;

export function getFileMeta(filename: string) {
	const ext = filename.split(".").pop()?.toLowerCase() ?? "";
	const meta = EXT_MAP[ext] ?? { icon: File };
	return { ext, ...meta };
}

export function formatSize(bytes?: number): string {
	if (bytes == null) return "";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isTooLarge(sizeBytes?: number): boolean {
	return sizeBytes != null && sizeBytes > PREVIEW_SIZE_CAP;
}

export function isPreviewableImage(filename: string): boolean {
	const ext = filename.split(".").pop()?.toLowerCase() ?? "";
	return IMAGE_EXTS.has(ext);
}
