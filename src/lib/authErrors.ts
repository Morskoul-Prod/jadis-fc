const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  user_already_exists: 'Un compte existe déjà avec cet e-mail.',
  weak_password: 'Mot de passe trop faible.',
  over_request_rate_limit: 'Trop de tentatives, réessaie dans un instant.',
}

export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code
  return (code && MESSAGES[code]) || 'Une erreur est survenue. Réessaie.'
}
