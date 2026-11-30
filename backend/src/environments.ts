import dotenv from "dotenv";
import { resolveSessionSecret } from "./sessionSecret";

console.log("NODE_ENV: " + process.env.NODE_ENV);

const result = dotenv.config();

if (result.error) {
  if (process.env.NODE_ENV === "development") {
    console.error(".env file not found. This is an error condition in development. Additional error is logged below");
    throw result.error;
  }

  // In production, environment variables are injected into the container environment. We should not even have
  // a .env file inside the running container.
}

interface Environment {
  port: number;
  session_secret: string;
  pi_api_key: string;
  pi_testnet_api_key: string;
  platform_api_url: string;
  mongo_host: string;
  mongo_uri: string;
  mongo_db_name: string;
  mongo_user: string;
  mongo_password: string;
  frontend_url: string;
}

const normalizeMongoUri = (value: string | undefined): string => {
  const trimmed = (value || "").trim();
  const withoutAssignment = trimmed.replace(/^MONGODB_URI\s*=\s*/i, "").trim();
  const quote = withoutAssignment[0];

  if ((quote === '"' || quote === "'") && withoutAssignment.endsWith(quote)) {
    return withoutAssignment.slice(1, -1).trim();
  }

  return withoutAssignment;
};

const env: Environment = {
  port: parseInt(process.env.PORT || "8000"),
  // The API entry is also imported by session-free Testnet proxy requests.
  // Validate only when local session middleware actually needs its key.
  get session_secret() { return resolveSessionSecret(process.env); },
  pi_api_key: process.env.PI_API_KEY || "",
  pi_testnet_api_key: process.env.PI_TESTNET_API_KEY || "",
  platform_api_url: process.env.PLATFORM_API_URL || "https://api.minepi.com",
  mongo_host: process.env.MONGO_HOST || "localhost:27017",
  mongo_uri: normalizeMongoUri(process.env.MONGODB_URI),
  mongo_db_name: process.env.MONGODB_DATABASE_NAME || "demo-app",
  mongo_user: process.env.MONGODB_USERNAME || "",
  mongo_password: process.env.MONGODB_PASSWORD || "",
  frontend_url: process.env.FRONTEND_URL || "http://localhost:3314",
};

export default env;
