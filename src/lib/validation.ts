// Mêmes règles que la contrainte profiles_username_format (migration profiles).
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,20}$/
export const PASSWORD_MIN_LENGTH = 8

export function usernameError(username: string): string | null {
  return USERNAME_PATTERN.test(username)
    ? null
    : 'Pseudo : 3 à 20 caractères (lettres sans accent, chiffres, - ou _).'
}

export function passwordError(password: string): string | null {
  return password.length >= PASSWORD_MIN_LENGTH
    ? null
    : `Mot de passe : ${PASSWORD_MIN_LENGTH} caractères minimum.`
}
