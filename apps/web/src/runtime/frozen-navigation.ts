import type { Location } from './communication';

/** Native FROZEN navigation replaces the first frozen branch and uses its origin parent as link context. */
export function frozenFolderRoute(route: readonly Location[], resolvedLocation: Location): Location[] {
  const boundary = route.findIndex(location => location.frozen === true);
  const prefix = boundary < 0 ? [...route] : route.slice(0, boundary);
  const origin = prefix.at(-1);
  if (!origin) throw new Error('A frozen folder needs an existing origin page.');
  return [...prefix, { ...resolvedLocation, linkedContext: origin.id, frozen: true }];
}
