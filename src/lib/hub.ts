import type { HubPerson, HubStats } from "./api";
import { formatPlaytime } from "./format";
import { formatNumber, t } from "./i18n";
import { titleOrder } from "./library";

export interface HubGroups {
  asking: HubPerson[];
  friends: HubPerson[];
  asked: HubPerson[];
}

export function groupPeople(people: readonly HubPerson[]): HubGroups {
  const { compare } = titleOrder();
  const played = (p: HubPerson) => p.stats?.minutes ?? -1;
  const of = (relation: HubPerson["relation"]) => people.filter((p) => p.relation === relation).sort((a, b) => compare(a.name, b.name));
  return { asking: of("asking"), friends: of("friend").sort((a, b) => played(b) - played(a)), asked: of("asked") };
}

export const friendCodeText = (code: string): string => code.replace(/^(.{4})(.+)$/, "$1-$2");

export function personLine(person: HubPerson): string {
  const top = person.stats?.top[0]?.title;
  const minutes = person.stats?.minutes;
  return [minutes == null ? null : formatPlaytime(minutes), top].filter(Boolean).join(" · ") || person.bio || t.activity.hub.notShared;
}

export const statTiles = (stats: HubStats): { label: string; value: string }[] => {
  const tx = t.activity.hub;
  const count = (n: number | null) => (n === null ? "0" : formatNumber(n));
  return [
    { label: tx.hours, value: stats.minutes === null ? tx.notShared : formatPlaytime(stats.minutes) },
    { label: tx.games, value: count(stats.games) },
    { label: tx.finished, value: count(stats.finished) },
    { label: tx.perfect, value: count(stats.perfect) },
  ];
};
