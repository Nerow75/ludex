const REPO = "https://github.com/Nerow75/ludex";

export const RELEASE = { version: "0.8", tag: "0.8.0", megabytes: 10.8 } as const;

export const NEXT_VERSION: string | null = null;

export const LINKS = {
  repo: REPO,
  download: `${REPO}/releases/download/v${RELEASE.tag}/Ludex_${RELEASE.tag}_x64-setup.exe`,
  notes: `${REPO}/releases/tag/v${RELEASE.tag}`,
  releases: `${REPO}/releases`,
  issues: `${REPO}/issues`,
  licence: `${REPO}/blob/main/LICENSE`,
  support: "https://ko-fi.com/nerow",
  privacy: { fr: `${REPO}/blob/main/PRIVACY.md`, en: `${REPO}/blob/main/PRIVACY.en.md` },
  online: { fr: "regles/", en: "../regles/#en" },
} as const;
