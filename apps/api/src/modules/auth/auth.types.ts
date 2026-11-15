export interface AuthPrincipal {
  userId: string;
  sessionId: string;
  securityVersion: number;
  roles: string[];
  permissions: string[];
}

export interface AuthRequest { headers: Record<string, string | string[] | undefined>; auth?: AuthPrincipal; }
