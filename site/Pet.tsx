export function Pet({ asleep = false }: { asleep?: boolean }) {
  return <span className={asleep ? "pet is-asleep" : "pet"} data-pet aria-hidden="true" />;
}
