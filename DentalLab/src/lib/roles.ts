/**
 * Role-based access helpers, built on `RoleService` (see `crossOrgServices.ts`)
 * — Dataverse's built-in Security Roles table, read cross-org from DT New like
 * every other table this app uses. Roles themselves aren't created/edited from
 * this app, only read, so these are lookups only, not the full CRUD shape.
 */
import { getContext } from '@microsoft/power-apps/app';
import { RoleService, SystemusersService } from './crossOrgServices';
import type { Role } from '../generated/models/RoleModel';
import { rows, MAX_PAGE } from './dv';

/** All security roles defined in the DT New environment. */
export async function getAllRoles(): Promise<Role[]> {
  try {
    return await rows(RoleService.getAll({ select: ['roleid', 'name'], orderBy: ['name asc'] }));
  } catch (e) {
    console.warn('[roles] getAllRoles failed — role-based access will fail open:', e);
    return [];
  }
}

/** The security roles assigned to a given Dataverse systemuser (DT New environment). */
export async function getUserRoles(systemUserId: string): Promise<Role[]> {
  if (!systemUserId) return [];
  try {
    return await rows(
      RoleService.getAll({
        select: ['roleid', 'name'],
        filter: `systemuserroles_association/any(o:o/systemuserid eq ${systemUserId})`,
      }),
    );
  } catch (e) {
    // Most likely cause: the signed-in account lacks Read privilege on the
    // Role table or the systemuserroles_association relationship — Security
    // Roles is a system table, not every user can read it by default. When
    // this happens, role-based restrictions silently fail open (see callers).
    console.warn(
      `[roles] getUserRoles(${systemUserId}) failed — role-based access will fail open. ` +
        'Check that this user has Read privilege on Role / Security Role in Dataverse:',
      e,
    );
    return [];
  }
}

/** Whether the given user has a role whose name matches one of `roleNames` (case-insensitive). */
export async function userHasRole(systemUserId: string, roleNames: string[]): Promise<boolean> {
  const wanted = new Set(roleNames.map((n) => n.toLowerCase()));
  const roles = await getUserRoles(systemUserId);
  return roles.some((r) => wanted.has((r.name || '').toLowerCase()));
}

function normalizeName(s: string | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Resolves the signed-in Power Apps user to their DT New systemuser record
 * (same match used for "current doctor" elsewhere: AAD object id, then UPN,
 * then full name), then returns the names of the Dataverse security roles
 * assigned to them.
 *
 * Returns `[]` if the user can't be matched, OR if the signed-in account
 * can't read the Role table/role-assignment relationship (Security Roles is
 * a system table — regular users may not have read privilege on it; see the
 * note in crossOrgServices.ts). Callers should treat `[]` as "unknown, don't
 * restrict anything" rather than "this user has no roles", since the two are
 * indistinguishable from here by return value alone — check the console for
 * a `[roles]`-prefixed warning naming which one actually happened.
 */
export async function resolveCurrentUserRoleNames(): Promise<string[]> {
  try {
    const [ctx, users] = await Promise.all([
      getContext(),
      rows(
        SystemusersService.getAll({
          select: [
            'systemuserid',
            'fullname',
            'domainname',
            'internalemailaddress',
            'azureactivedirectoryobjectid',
          ],
          maxPageSize: MAX_PAGE,
        }),
      ),
    ]);
    const u = ctx.user ?? {};
    const oid = u.objectId?.toLowerCase().trim();
    const upn = u.userPrincipalName?.toLowerCase().trim();
    const fname = normalizeName(u.fullName);
    const match =
      (oid && users.find((d) => d.azureactivedirectoryobjectid?.toLowerCase() === oid)) ||
      (upn &&
        users.find(
          (d) =>
            d.domainname?.toLowerCase() === upn || d.internalemailaddress?.toLowerCase() === upn,
        )) ||
      (fname && users.find((d) => normalizeName(d.fullname) === fname)) ||
      null;
    if (!match) {
      console.warn(
        '[roles] resolveCurrentUserRoleNames: could not match the signed-in user to a DT New systemuser record (checked AAD object id, UPN, full name) — role-based access will fail open.',
        { oid, upn, fname },
      );
      return [];
    }
    const roles = await getUserRoles(match.systemuserid);
    if (roles.length === 0) {
      console.warn(
        `[roles] resolveCurrentUserRoleNames: matched user "${match.fullname}" (${match.systemuserid}) but they have zero Dataverse security roles assigned, or the read failed — role-based access will fail open.`,
      );
    } else {
      console.info(
        `[roles] resolveCurrentUserRoleNames: user "${match.fullname}" has roles:`,
        roles.map((r) => r.name),
      );
    }
    return roles.map((r) => r.name || '').filter(Boolean);
  } catch (e) {
    console.warn('[roles] resolveCurrentUserRoleNames failed — role-based access will fail open:', e);
    return [];
  }
}

// Only this app's own roles ("Dental Lab Request-<Role>") count here — a user
// can simultaneously hold roles from other apps/modules in the same tenant
// (e.g. "Pulse Admin", "HomeCare-Nurse"), and those must NOT affect DentalLab
// Pro's access rules just because they happen to contain a matched keyword
// like "admin". Dataverse's own built-in "System Administrator" is the one
// deliberate exception, matched exactly (not a loose keyword) so nothing else
// slips in through it.
const APP_ROLE_PREFIX = 'dentallabrequest';

function isSystemAdministrator(name: string): boolean {
  return name.toLowerCase().replace(/[^a-z]/g, '') === 'systemadministrator';
}

/** Returns the app-specific suffix (e.g. "dentist"), or "*" for a Dataverse
 * System Administrator (always treated as the broadest access), or `null`
 * if the role belongs to neither category and should be ignored entirely. */
function appRoleSuffix(name: string): string | null {
  if (isSystemAdministrator(name)) return '*';
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  return key.startsWith(APP_ROLE_PREFIX) ? key.slice(APP_ROLE_PREFIX.length) : null;
}

// Roles whose security-role spec grants visibility into every case, not just
// ones the signed-in user created themselves (Admin/Manager, Senior Dentist,
// Advisor, and Lab Supervisor all show "(All)"/"View All" in the access
// matrix — only plain Dentist is restricted to its own records).
const ALL_CASES_KEYWORDS = ['admin', 'manager', 'readall', 'seniordentist', 'advisor', 'labsupervisor'];

/**
 * True only when the user's role(s) restrict them to cases they personally
 * created — i.e. they hold this app's "Dentist" role and no other DentalLab
 * Pro role that grants broader access. Unresolved/unknown roles (`[]`) are
 * NOT restricted — same fail-open reasoning as `resolveCurrentUserRoleNames`:
 * a Role-table read problem should never hide a dentist's own cases from them.
 */
export function isOwnCasesOnly(roleNames: string[]): boolean {
  const suffixes = roleNames.map(appRoleSuffix).filter((s): s is string => s !== null);
  if (suffixes.length === 0) return false;
  const hasAllCasesRole = suffixes.some(
    (s) => s === '*' || ALL_CASES_KEYWORDS.some((w) => s.includes(w)),
  );
  if (hasAllCasesRole) return false;
  return suffixes.some((s) => s.includes('dentist'));
}

// Roles that can see every case but never create or change one — e.g. "Dental
// Lab Request-PX Team", a read-only oversight role. A Dataverse System
// Administrator is never treated as view-only, no matter what other role
// names they also happen to hold.
const VIEW_ONLY_KEYWORDS = ['pxteam'];

/**
 * True when every one of the user's DentalLab Pro roles is a view-only role
 * (and they hold at least one). A user who ALSO holds a role that grants
 * create/edit access (Admin, Dentist, Lab Supervisor, ...) is not restricted —
 * broader access always wins, same additive-privilege reasoning as
 * `isOwnCasesOnly`. Unresolved/unknown roles (`[]`) are NOT restricted.
 */
export function isViewOnly(roleNames: string[]): boolean {
  const suffixes = roleNames.map(appRoleSuffix).filter((s): s is string => s !== null);
  if (suffixes.length === 0) return false;
  if (suffixes.some((s) => s === '*')) return false;
  return suffixes.every((s) => VIEW_ONLY_KEYWORDS.some((w) => s.includes(w)));
}
