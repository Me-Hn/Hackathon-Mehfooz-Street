export function allowedOrigins(env: NodeJS.ProcessEnv) {
  const origins = (env.APP_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
  for (const origin of origins) {
    const url = URL.parse(origin);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
      throw new Error('APP_ORIGINS must contain exact HTTP or HTTPS origins.');
    }
  }
  return origins;
}

export function listenerSettings(env: NodeJS.ProcessEnv) {
  const host = env.HOST ?? '127.0.0.1';
  const rawPort = env.PORT ?? '3000';
  const port = Number(rawPort);
  if (!/^[0-9]+$/.test(rawPort) || port < 0 || port > 65535 || !host.trim()) {
    throw new Error('HOST and PORT must identify a valid HTTP listener.');
  }

  const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = env;
  if (SUPABASE_URL || SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY) {
    const project = URL.parse(SUPABASE_URL ?? '');
    if (project?.protocol !== 'https:' || project.href !== project.origin + '/'
        || !SUPABASE_SECRET_KEY?.startsWith('sb_secret_') || !SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) {
      throw new Error('Supply the HTTPS SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY together.');
    }
  }
  if (env.DEMO_SIMULATION !== undefined && !['true', 'false'].includes(env.DEMO_SIMULATION)) {
    throw new Error('DEMO_SIMULATION must be true or false.');
  }
  if (env.OSRM_URL) {
    const url = URL.parse(env.OSRM_URL);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.search || url.hash || url.username || url.password) {
      throw new Error('OSRM_URL must be an HTTP or HTTPS endpoint.');
    }
  }
  if (env.DISPATCH_OFFER_SECONDS !== undefined) {
    const seconds = Number(env.DISPATCH_OFFER_SECONDS);
    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 600) {
      throw new Error('DISPATCH_OFFER_SECONDS must be an integer from 5 to 600.');
    }
  }
  return { host, port };
}
