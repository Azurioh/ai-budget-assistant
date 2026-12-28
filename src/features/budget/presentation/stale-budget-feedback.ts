const STALE_MESSAGE = 'Le budget a changé depuis l’affichage. Tes modifications n’ont pas été enregistrées.'

/** @param refresh Revalidates the visible budget while keeping the open form mounted.
 * @returns A message explaining whether the read succeeded. */
export async function refreshStaleBudget(refresh: () => Promise<void>): Promise<string> {
  try {
    await refresh()
    return `${STALE_MESSAGE} Vérifie les informations à jour avant de recommencer.`
  } catch {
    return `${STALE_MESSAGE} Actualise la page avant de recommencer.`
  }
}
