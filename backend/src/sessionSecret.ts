type SessionEnvironment = {
  NODE_ENV?: string;
  VERCEL?: string;
  SESSION_SECRET?: string;
};

const localDevelopmentSecret = "This is my session secret";

export function resolveSessionSecret(environment: SessionEnvironment): string {
  const secret = environment.SESSION_SECRET;
  const configured = Boolean(secret?.trim());
  const production = environment.NODE_ENV === "production" || Boolean(environment.VERCEL);
  const knownDefault = secret?.trim().toLowerCase() === localDevelopmentSecret.toLowerCase();

  if (production && (!configured || knownDefault)) {
    // Never include the supplied value in an error or generate a different key
    // per process: all production instances must use the same private key.
    throw new Error("A private SESSION_SECRET is required for production sessions");
  }

  return configured ? secret! : localDevelopmentSecret;
}
