import { AuthError } from './auth-error.js';
import { ApiError } from './api-error.js';

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type ProfileRole = 'CITIZEN' | 'MODERATOR';
type ProviderRole = 'DISPATCHER' | 'DRIVER';

export type Viewer = {
  id: string;
  role: ProfileRole;
  donor: boolean;
  providers: { id: string; role: ProviderRole }[];
  hospitals: string[];
};

type ProfileRow = {
  id: string;
  role: ProfileRole;
  donor_opt_in: boolean;
  provider_memberships: { provider_id: string; role: ProviderRole }[];
  hospital_memberships: { hospital_id: string }[];
};

function getSubject(token: string, issuer: string): string | null {
  const [, encodedClaims] = token.split('.');
  let claims: {
    sub?: unknown;
    iss?: unknown;
    aud?: unknown;
    exp?: unknown;
    role?: unknown;
    is_anonymous?: unknown;
  } | null;

  try {
    claims = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const audience = claims?.aud;
  if (
    claims?.iss !== issuer ||
    (audience !== 'authenticated' && !(Array.isArray(audience) && audience.includes('authenticated'))) ||
    typeof claims.exp !== 'number' ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp <= Date.now() / 1000 ||
    claims.role !== 'authenticated' ||
    claims.is_anonymous === true ||
    typeof claims.sub !== 'string' ||
    !uuid.test(claims.sub)
  ) {
    return null;
  }

  return claims.sub.toLowerCase();
}

export function createSupabase(env: NodeJS.ProcessEnv) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = env;
  const project = URL.parse(SUPABASE_URL ?? '');
  if (
    project?.protocol !== 'https:' ||
    project.href !== project.origin + '/' ||
    !SUPABASE_PUBLISHABLE_KEY ||
    !SUPABASE_SECRET_KEY
  ) {
    return null;
  }

  const projectUrl = project.origin;
  const issuer = projectUrl + '/auth/v1';
  const publishableKey = SUPABASE_PUBLISHABLE_KEY;
  const secretKey = SUPABASE_SECRET_KEY;

  async function request(url: string, headers: Record<string, string>) {
    return send(url, { headers });
  }

  async function send(url: string, options: RequestInit) {
    try {
      return await fetch(url, {
        ...options,
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new AuthError('AUTH_UNAVAILABLE');
    }
  }

  async function rpc<Result>(name: string, args: Record<string, unknown>): Promise<Result> {
    const response = await send(`${projectUrl}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: secretKey, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      switch (error?.code) {
        case 'PT400': throw new ApiError('INVALID_REQUEST');
        case 'PT403': throw new AuthError('FORBIDDEN');
        case 'PT404': throw new ApiError('NOT_FOUND');
        case 'PT409': throw new ApiError('CONFLICT');
        default: throw new ApiError('DATA_UNAVAILABLE');
      }
    }
    if (response.status === 204) {
      return undefined as Result;
    }
    return readJson(response);
  }

  async function readJson(response: Response) {
    if (!response.ok) {
      throw new AuthError('AUTH_UNAVAILABLE');
    }

    try {
      return await response.json();
    } catch {
      throw new AuthError('AUTH_UNAVAILABLE');
    }
  }

  async function readRows<Row>(table: string, filters: Record<string, string>): Promise<Row[]> {
    const query = new URLSearchParams(filters);
    const response = await request(`${projectUrl}/rest/v1/${table}?${query}`, { apikey: secretKey });
    const rows = await readJson(response);
    if (!Array.isArray(rows)) {
      throw new AuthError('AUTH_UNAVAILABLE');
    }
    return rows;
  }

  async function verifyUser(token: string): Promise<string | null> {
    const subject = getSubject(token, issuer);
    if (!subject) {
      return null;
    }

    // Supabase Auth validates the signature and session for this exact token.
    const response = await request(issuer + '/user', {
      apikey: publishableKey,
      authorization: `Bearer ${token}`,
    });

    if ([400, 401, 403, 404].includes(response.status)) {
      return null;
    }

    const user = await readJson(response);
    return user?.id === subject && user.is_anonymous !== true ? subject : null;
  }

  async function getViewer(profileId: string): Promise<Viewer | null> {
    const [profile] = await readRows<ProfileRow>('profiles', {
      select: 'id,role,donor_opt_in,provider_memberships(provider_id,role),hospital_memberships(hospital_id)',
      id: `eq.${profileId}`,
      limit: '1',
    });

    if (!profile) {
      return null;
    }
    if (profile.id !== profileId) {
      throw new AuthError('AUTH_UNAVAILABLE');
    }

    return {
      id: profile.id,
      role: profile.role,
      donor: profile.role === 'CITIZEN' && profile.donor_opt_in === true,
      providers: profile.provider_memberships.map(({ provider_id, role }) => ({ id: provider_id, role })),
      hospitals: profile.hospital_memberships.map(({ hospital_id }) => hospital_id),
    };
  }

  async function canReadIncident(viewer: Viewer, incidentId: string) {
    const owned = await readRows<{ id: string }>('incidents', {
      select: 'id',
      id: `eq.${incidentId}`,
      created_by: `eq.${viewer.id}`,
      limit: '1',
    });
    if (owned.some(({ id }) => id === incidentId)) {
      return true;
    }
    if (viewer.providers.length === 0) {
      return false;
    }

    const [assignment] = await readRows<{ provider_id: string; driver_id: string | null }>('assignments', {
      select: 'provider_id,driver_id',
      incident_id: `eq.${incidentId}`,
      status: 'eq.ACCEPTED',
      limit: '1',
    });

    return assignment !== undefined && viewer.providers.some(({ id, role }) =>
      id === assignment.provider_id &&
      (role === 'DISPATCHER' || (role === 'DRIVER' && assignment.driver_id === viewer.id)),
    );
  }

  async function ready() {
    try {
      const [auth] = await Promise.all([
        request(issuer + '/health', { apikey: publishableKey }),
        readRows('donor_profiles', { select: 'profile_id', limit: '0' }),
      ]);
      return auth.ok;
    } catch {
      return false;
    }
  }

  return { verifyUser, getViewer, canReadIncident, readRows, rpc, ready };
}

export type Database = ReturnType<typeof createSupabase>;

export function requireDatabase(database: Database) {
  if (!database) {
    throw new ApiError('DATA_UNAVAILABLE');
  }
  return database;
}
