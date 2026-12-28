const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  ACCOUNT_KIND_LINKED_INCOME: 'Délie d’abord les revenus liés à ce compte avant de changer son type.',
  ACCOUNT_NOT_FOUND: 'Ce compte est introuvable. Actualisez la page et réessayez.',
  ASPSP_PSU_ACTION_REQUIRED: 'Votre banque vous demande une action. Consultez votre espace bancaire, puis reconnectez le compte.',
  ASPSP_RATE_LIMIT_EXCEEDED: 'La banque a limité les demandes. Attendez six heures avant de réessayer.',
  ASPSP_TIMEOUT: 'La banque a mis trop de temps à répondre. Réessayez.',
  CLOSED_SESSION: 'L’accès bancaire est fermé. Reconnectez le compte pour le synchroniser.',
  DATABASE_ERROR: 'La base de données locale est inaccessible. Vérifiez qu’elle est en cours d’exécution, puis réessayez.',
  EXPIRED_SESSION: 'L’accès bancaire a expiré. Reconnectez le compte pour le synchroniser.',
  NETWORK_ERROR: 'Impossible de joindre la banque. Réessayez.',
  PSU_HEADER_NOT_PROVIDED: 'Retirez le réglage de l’adresse IP bancaire, puis redémarrez l’application.',
  RECONNECT_REQUIRED: 'Le compte nécessite une nouvelle autorisation. Reconnectez-le pour le synchroniser.',
  REQUEST_TIMEOUT: 'Le délai de la demande a expiré. Réessayez.',
  REVOKED_SESSION: 'L’accès bancaire a été révoqué. Reconnectez le compte pour le synchroniser.',
  SYNC_DATA_LIMIT: 'La banque a renvoyé trop de données en une fois. Aucune opération n’a été enregistrée. Réessayez plus tard.',
  SYNC_IN_PROGRESS: 'Une synchronisation est déjà en cours pour ce compte.',
  SYNC_INTERRUPTED: 'La synchronisation précédente a été interrompue. Réessayez.',
  UNSUPPORTED_ACCOUNT_KIND: 'La banque ne permet pas de connecter ce type de compte.',
}

/** The owner-facing dashboard load failure. */
export const BANK_DATA_UNAVAILABLE = 'Impossible de charger les données bancaires. Vérifiez que la base de données locale est en cours d’exécution, puis réessayez.'

/** @param options A possible error code and a fallback for the attempted action.
 * @returns A plain-language message without bank or internal diagnostics.
 */
export function bankErrorMessage(options: { code: string | null; fallback: string }) {
  if (options.code && Object.hasOwn(ERROR_MESSAGES, options.code)) {
    return ERROR_MESSAGES[options.code] ?? options.fallback
  }
  return options.fallback
}
