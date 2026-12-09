const destinations = ['map', 'library', 'library-map', 'shared-library', 'idea-playground', 'knowledge-backpack', 'farm', 'mailbox'] as const
export type VillageDestination = typeof destinations[number]

export function villageDestination(value: string | null): VillageDestination | undefined {
  return destinations.find(destination => destination === value)
}
