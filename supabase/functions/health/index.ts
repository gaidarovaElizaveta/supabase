/**
 * Edge Function health — GET → 200 {"status":"ok"}.
 * verify_jwt = false (config.toml): открыта для проверки без ключей.
 */
import { health } from '../_shared/health.ts';

Deno.serve(health);
