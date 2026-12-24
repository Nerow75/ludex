const REPO = "https://github.com/Nerow75/ludex";

export const NEXT_VERSION_PENDING = false;

export const LINKS = {
  repo: REPO,
  download: `${REPO}/releases/latest`,
  releases: `${REPO}/releases`,
  issues: `${REPO}/issues`,
  licence: `${REPO}/blob/main/LICENSE`,
  support: "https://ko-fi.com/nerow",
  privacy: { fr: `${REPO}/blob/main/PRIVACY.md`, en: `${REPO}/blob/main/PRIVACY.en.md` },
  online: { fr: "regles/", en: "../regles/#en" },
} as const;
