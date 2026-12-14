// `wui dev`: the /api/app-security backend, mocked. The session user is the fixtures' own
// ("user": { "userName" }, else "dev"), an administrator in every group below — so every
// role reads as granted, as on a deployment where no admin has assigned groups yet.

const GROUPS = [
  { id: 1, name: 'Administrateurs' },
  { id: 2, name: 'Exploitants' },
  { id: 3, name: 'Maintenance' }
];

export default {
  'GET /api/app-security/health': () => ({ ok: true, service: 'app-security', mock: true }),

  'GET /api/app-security/me': ({ fixtures }) => ({
    ok: true,
    username: fixtures?.user?.userName ?? 'dev',
    userId: 0,
    admin: true,
    groups: GROUPS.map((group) => group.name)
  }),

  'GET /api/app-security/groups': () => ({ ok: true, groups: GROUPS }),

  // The only writer of the assignments. The mock user is root (every role, never locked
  // out): a well-formed request is accepted, normalized as the backend does, and changes
  // nothing — the datapoints live in the browser's mock.
  'POST /api/app-security/assignments': ({ body }) => {
    const { module, assignments } = body ?? {};
    if (typeof module !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(module) || !assignments || typeof assignments !== 'object') {
      throw Object.assign(new Error("expected { module, assignments: { <role>: [<group>, …] } }"), { status: 400 });
    }
    const normalized = {};
    for (const [role, groups] of Object.entries(assignments)) {
      const names = [...new Set((Array.isArray(groups) ? groups : []).map((group) => String(group).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      if (names.length > 0) normalized[role] = names;
    }
    return { ok: true, module, assignments: normalized, mock: true };
  }
};
