declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    UPSTOX_CLIENT_ID?: string;
    UPSTOX_CLIENT_SECRET?: string;
    UPSTOX_REDIRECT_URI?: string;
    TOKEN_ENCRYPTION_KEY?: string;
  }
}
