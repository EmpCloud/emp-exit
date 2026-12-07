// ============================================================================
// ALUMNI SERVICE
// Manages alumni opt-in, profiles, and directory.
// ============================================================================

import { getDB } from "../../db/adapters";
import { findUserById, getEmpCloudDB } from "../../db/empcloud";
import { NotFoundError, ConflictError } from "../../utils/errors";
import { logger } from "../../utils/logger";

export async function optIn(
  orgId: number,
  employeeId: number,
  exitRequestId: string,
) {
  const db = getDB();

  // Verify exit request belongs to this org and employee
  const exit = await db.findOne<any>("exit_requests", {
    id: exitRequestId,
    organization_id: orgId,
    employee_id: employeeId,
  });
  if (!exit) {
    throw new NotFoundError("Exit request", exitRequestId);
  }

  // Check if already opted in
  const existing = await db.findOne("alumni_profiles", {
    exit_request_id: exitRequestId,
  });
  if (existing) {
    throw new ConflictError("Alumni profile already exists for this exit");
  }

  // Fetch employee info for defaults
  const employee = await findUserById(employeeId);

  const profile = await db.create("alumni_profiles", {
    exit_request_id: exitRequestId,
    employee_id: employeeId,
    organization_id: orgId,
    personal_email: employee?.email || null,
    opted_in: true,
    last_designation: employee?.designation || null,
    exit_date: exit.actual_exit_date || exit.last_working_date || null,
  });

  logger.info(`Alumni opt-in: employee ${employeeId} for exit ${exitRequestId}`);
  return profile;
}

export async function getProfile(orgId: number, profileId: string) {
  const db = getDB();
  const profile = await db.findOne("alumni_profiles", {
    id: profileId,
    organization_id: orgId,
  });
  if (!profile) {
    throw new NotFoundError("Alumni profile", profileId);
  }
  return profile;
}

export async function updateProfile(
  orgId: number,
  profileId: string,
  data: {
    personal_email?: string;
    phone?: string;
    linkedin_url?: string;
    opted_in?: boolean;
  },
) {
  const db = getDB();

  const existing = await db.findOne("alumni_profiles", {
    id: profileId,
    organization_id: orgId,
  });
  if (!existing) {
    throw new NotFoundError("Alumni profile", profileId);
  }

  const updated = await db.update("alumni_profiles", profileId, data);
  logger.info(`Alumni profile updated: ${profileId}`);
  return updated;
}

function mysqlRows<T>(result: any): T[] {
  return Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;
}
export async function listAlumni(
  orgId: number,
  params: { search?: string; page?: number; perPage?: number },
) {
  const db = getDB();
  const empDb = getEmpCloudDB();
  const page = params.page || 1;
  const perPage = params.perPage || 20;
  const offset = (page - 1) * perPage;
  const search = params.search?.trim();
  const searchTerm = search ? `%${search}%` : undefined;
  let matchingEmployeeIds: number[] = [];

  // EmpCloud users are read through their configured connection. A hard-coded
  // cross-schema join fails when the master schema name or DB permissions vary.
  if (searchTerm) {
    const matchingUsers = await empDb("users")
      .where({ organization_id: orgId })
      .where((query: any) =>
        query
          .where("first_name", "like", searchTerm)
          .orWhere("last_name", "like", searchTerm)
          .orWhere("email", "like", searchTerm),
      )
      .select("id");
    matchingEmployeeIds = matchingUsers.map((user: { id: number }) => Number(user.id));
  }

  const userMatchSql = matchingEmployeeIds.length
    ? ` OR ap.employee_id IN (${matchingEmployeeIds.map(() => "?").join(", ")})`
    : "";
  const profileWhereSql = searchTerm
    ? `AND (ap.personal_email LIKE ? OR ap.last_designation LIKE ?${userMatchSql})`
    : "";
  const profileParams: any[] = [orgId];
  if (searchTerm) profileParams.push(searchTerm, searchTerm, ...matchingEmployeeIds);

  const rows = await db.raw<any>(
    `SELECT ap.*
     FROM alumni_profiles ap
     WHERE ap.organization_id = ? AND ap.opted_in = 1 ${profileWhereSql}
     ORDER BY ap.created_at DESC
     LIMIT ? OFFSET ?`,
    [...profileParams, perPage, offset],
  );
  const countRows = mysqlRows<{ total: number | string }>(await db.raw<any>(
    `SELECT COUNT(*) as total FROM alumni_profiles ap
     WHERE ap.organization_id = ? AND ap.opted_in = 1 ${profileWhereSql}`,
    profileParams,
  ));

  const profiles = mysqlRows<any>(rows);
  const employeeIds = [...new Set(profiles.map((profile: any) => Number(profile.employee_id)))];
  const employees = employeeIds.length
    ? await empDb("users")
        .where({ organization_id: orgId })
        .whereIn("id", employeeIds)
        .select("id", "first_name", "last_name", "email")
    : [];
  const employeeById = new Map(employees.map((employee: any) => [Number(employee.id), employee]));
  const data = profiles.map((profile: any) => {
    const employee = employeeById.get(Number(profile.employee_id));
    return {
      ...profile,
      first_name: employee?.first_name ?? null,
      last_name: employee?.last_name ?? null,
      work_email: employee?.email ?? null,
    };
  });

  return { data, total: Number(countRows[0]?.total || 0), page, perPage };
}
