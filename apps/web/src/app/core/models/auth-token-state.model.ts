/** In-memory token state owned by `SessionService` and mirrored to session storage. */
export interface AuthTokenState {
  accessToken: string | null;
  refreshToken: string | null;
  expiresIn: number;
  refreshExpiresIn: number;
}
